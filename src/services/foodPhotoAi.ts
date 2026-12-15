/**
 * Meal-photo calorie estimates from Claude, called straight from the phone.
 *
 * The Anthropic API key is pasted into Settings → Food photo AI once and kept in the phone's
 * secure storage (Keychain on iOS, Keystore-encrypted preferences on Android), exactly like the
 * Garmin key: never in the source code, never in the app bundle, never in SQLite or backups,
 * and never in a log or error message. The repo is public; nothing secret is in it.
 *
 * Only the photo (if any), the food name you typed, your optional note and the names of foods in the local list are sent. No
 * health data leaves the phone. Results are checked and shaped in domain/nutrition/photoEstimate.
 */
import Anthropic from '@anthropic-ai/sdk';
import * as SecureStore from 'expo-secure-store';

import { TUNABLES } from '@/config/tunables';
import { estimateRequestText, PHOTO_ESTIMATE_SCHEMA, parsePhotoEstimate, type PhotoEstimate } from '@/domain/nutrition/photoEstimate';

const KEY_ITEM = 'foodAi.anthropicKey';

export type FoodAiErrorKind = 'no_key' | 'bad_key' | 'offline' | 'busy' | 'too_large' | 'refused' | 'server';

/** A failure whose message is written for the person using the app and is shown as it is. */
export class FoodAiError extends Error {
  kind: FoodAiErrorKind;

  constructor(kind: FoodAiErrorKind, message: string) {
    super(message);
    this.name = 'FoodAiError';
    this.kind = kind;
  }
}

const NO_KEY = 'No Anthropic API key is saved. Add one in Settings → Food photo AI.';
const BAD_KEY = 'Anthropic did not accept the key. It may have been revoked. Create a new one in the Claude Console and paste it in Settings → Food photo AI.';
const OFFLINE = 'Could not reach Anthropic. Check your internet connection and try again.';
const BUSY = 'Anthropic is limiting requests right now. Try again in a minute.';
const TOO_LARGE = 'That photo is too large to send. Try again from the camera, or crop it first.';
const REFUSED = 'Claude declined to estimate this photo. Log it by searching instead.';

// ───────────────────────────── the key ─────────────────────────────

export async function saveFoodAiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_ITEM, key.trim());
}

export async function deleteFoodAiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_ITEM);
}

export async function hasFoodAiKey(): Promise<boolean> {
  return Boolean(await SecureStore.getItemAsync(KEY_ITEM));
}

async function client(): Promise<Anthropic> {
  const apiKey = await SecureStore.getItemAsync(KEY_ITEM);
  if (!apiKey) throw new FoodAiError('no_key', NO_KEY);
  return new Anthropic({ apiKey, timeout: TUNABLES.foodAi.timeoutSec * 1000, maxRetries: 2 });
}

/** Turns an SDK error into one with a message fit to show. Never includes the key. */
function explain(error: unknown): FoodAiError {
  if (error instanceof FoodAiError) return error;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return new FoodAiError('bad_key', BAD_KEY);
  if (error instanceof Anthropic.RateLimitError) return new FoodAiError('busy', BUSY);
  if (error instanceof Anthropic.ContentTooLargeError) return new FoodAiError('too_large', TOO_LARGE);
  if (error instanceof Anthropic.APIConnectionError) return new FoodAiError('offline', OFFLINE);
  // A 400 is usually "credit balance is too low"; Anthropic's own wording says so best.
  if (error instanceof Anthropic.BadRequestError) {
    const body = error.error as { error?: { message?: string } } | undefined;
    return new FoodAiError('server', `Anthropic refused the request: ${body?.error?.message ?? error.message}`);
  }
  if (error instanceof Anthropic.APIError) return new FoodAiError('server', `Anthropic returned an error (HTTP ${error.status ?? '?'}). Try again later.`);
  return new FoodAiError('server', 'Something went wrong while estimating. Try again.');
}

/**
 * Checks the saved key by looking up the model. This costs nothing: no tokens are used.
 * Returns a message to show; throws a FoodAiError with its own message when something is wrong.
 */
export async function testFoodAiKey(): Promise<string> {
  try {
    const model = await (await client()).models.retrieve(TUNABLES.foodAi.model);
    return `Connected. The key works and can use ${model.display_name}.`;
  } catch (error) {
    throw explain(error);
  }
}

// ───────────────────────────── the estimate ─────────────────────────────

const SYSTEM_PROMPT = `You estimate the food in a meal photo so it can go into a calorie log. The person mostly eats Indian food, home-cooked and from restaurants, and is usually vegetarian, but log what you see.

List every distinct item separately: each kind of roti or rice, each dal, sabzi or curry, raita, salad, chutney, pickle, papad, sweets, drinks, and visible ghee or butter on top.

Portions:
- Give the portion in Indian household units the person would recognise ("2 phulka", "1 katori", "1 cup cooked", "1 piece") and your best estimate of its weight in grams.
- Judge scale from the plate, katori, spoons and hands in the photo. A steel katori holds about 150 g of dal or sabzi; a phulka weighs about 30-35 g, a tawa paratha 60-80 g; a cup of cooked rice is about 150 g.
- If the person's note says how much they ate (for example "I had half"), report what they ate, not what is on the plate.

Calories and macros are for the whole portion, not per 100 g. Oil and ghee are the largest hidden calories in Indian food, so count them: assume home-style cooking (about one teaspoon of oil per katori of sabzi or dal) unless the food looks restaurant-style (glossy gravy, a layer of oil, cream or butter on top), then assume more. The person's note overrides what you assume ("less oil", "this is paneer, not tofu").

The food list below is what the person's app already knows, one "id | name" per line. When an item is the same food as one in the list, put that id in catalog_id exactly as written; the app will then use its own nutrition values and only your grams. Match only the same dish, not something merely similar. Otherwise leave catalog_id empty.

Set confidence to high, medium or low for each item. In note, give one short sentence on the biggest uncertainty (usually hidden oil or portion size). If the photo shows no food, return no items and say so in note.

Sometimes the person adds one food of their own that their list doesn't have, by name, with or without a photo. Then return just that one item under the name they gave. Without a photo, estimate one typical serving as it is usually made in an Indian home (or as the name and note describe it), and use the note to say what you assumed.`;

export interface EstimateRequest {
  /** JPEG, base64-encoded, no data: prefix. Optional when adding a food of your own by name. */
  base64?: string;
  /** Set when adding one food of your own that search couldn't find; the reply is one item with this name. */
  foodName?: string;
  /** Optional words from the person, e.g. "restaurant, ate half the rice". */
  hint: string;
  /** The local food list from catalogText(). */
  catalog: string;
  /** Ids in that list, used to throw away any id Claude made up. */
  knownIds: ReadonlySet<string>;
}

export async function estimateMealPhoto(request: EstimateRequest): Promise<PhotoEstimate> {
  const t = TUNABLES.foodAi;
  if (!request.base64 && !request.foodName?.trim()) throw new FoodAiError('server', 'Add a photo or a food name first.');
  if (request.base64 && request.base64.length > t.maxImageBase64Chars) throw new FoodAiError('too_large', TOO_LARGE);

  try {
    const api = await client();
    const text = estimateRequestText({ hint: request.hint, foodName: request.foodName, hasPhoto: Boolean(request.base64) });
    const response = await api.beta.messages.create({
      model: t.model,
      max_tokens: t.maxTokens,
      // If the model declines, the API retries the same request on a fallback model it picks.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: t.effort, format: { type: 'json_schema', schema: PHOTO_ESTIMATE_SCHEMA } },
      // The instructions and food list are the same for every photo, so they are cached.
      system: [
        { type: 'text', text: SYSTEM_PROMPT },
        { type: 'text', text: `Food list:\n${request.catalog}`, cache_control: { type: 'ephemeral' } },
      ],
      messages: [
        {
          role: 'user',
          content: request.base64
            ? [
                { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: request.base64 } },
                { type: 'text', text },
              ]
            : [{ type: 'text', text }],
        },
      ],
    });

    if (response.stop_reason === 'refusal') throw new FoodAiError('refused', REFUSED);
    if (response.stop_reason === 'max_tokens') throw new FoodAiError('server', 'The estimate was cut off before it finished. Try again.');

    const textBlock = response.content.find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') throw new FoodAiError('server', 'Claude sent back no estimate. Try again.');
    let json: unknown;
    try {
      json = JSON.parse(textBlock.text);
    } catch {
      throw new FoodAiError('server', 'Claude sent back an estimate this app could not read. Try again.');
    }
    return parsePhotoEstimate(json, request.knownIds);
  } catch (error) {
    throw explain(error);
  }
}
