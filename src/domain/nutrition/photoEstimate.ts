/**
 * Meal-photo estimates: the shape Claude is asked to reply in, checking that reply, and turning
 * it into the editable list shown before anything is logged.
 *
 * Pure functions only. The network call lives in src/services/foodPhotoAi.ts.
 *
 * Where Claude says an item is a food already in the local list (by its id), the app keeps
 * Claude's portion in grams but uses its own per-100 g values (IFCT 2017, recipe estimates or
 * your own recipes). Claude's own calorie guess is used only for foods the list doesn't have.
 */
import { addMacros, scale, ZERO_MACROS, type Macros } from './types';

export type Confidence = 'high' | 'medium' | 'low';

/** One item as Claude reports it. Macros are for the whole portion, not per 100 g. */
export interface PhotoItem {
  name: string;
  /** Indian household units, e.g. "2 phulka", "1 katori", "1 cup cooked". */
  portion: string;
  grams: number;
  macros: Macros;
  /** Id of the same food in the local list, or null when it isn't there. */
  catalogId: string | null;
  confidence: Confidence;
}

export interface PhotoEstimate {
  items: PhotoItem[];
  /** One sentence on the biggest uncertainty, or why nothing was found. */
  note: string;
}

/**
 * JSON schema for Claude's reply (structured outputs). Every property is required and no others
 * are allowed; "no match" is an empty catalog_id rather than null to keep the schema simple.
 */
export const PHOTO_ESTIMATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'note'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'catalog_id', 'confidence'],
        properties: {
          name: { type: 'string' },
          portion: { type: 'string' },
          grams: { type: 'number' },
          kcal: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
          fiber_g: { type: 'number' },
          catalog_id: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
      },
    },
    note: { type: 'string' },
  },
} as const;

/** A single item never weighs more than this; anything bigger is a misread, not a meal. */
const MAX_ITEM_GRAMS = 2000;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * Checks Claude's reply and keeps only items that make sense. Structured outputs already
 * guarantee the shape, so this guards against odd values (negative grams, a 10 kg katori),
 * and against a catalogue id that isn't in the list.
 */
export function parsePhotoEstimate(raw: unknown, knownIds: ReadonlySet<string>): PhotoEstimate {
  const obj = (raw ?? {}) as { items?: unknown; note?: unknown };
  const list = Array.isArray(obj.items) ? obj.items : [];
  const items: PhotoItem[] = [];
  for (const entry of list) {
    const r = (entry ?? {}) as Record<string, unknown>;
    const name = text(r.name);
    const grams = Math.min(num(r.grams), MAX_ITEM_GRAMS);
    if (!name || grams <= 0) continue;
    const id = text(r.catalog_id);
    const confidence = r.confidence === 'high' || r.confidence === 'low' ? r.confidence : 'medium';
    items.push({
      name,
      portion: text(r.portion) || `${Math.round(grams)} g`,
      grams: Math.round(grams),
      macros: { kcal: num(r.kcal), proteinG: num(r.protein_g), carbsG: num(r.carbs_g), fatG: num(r.fat_g), fiberG: num(r.fiber_g) },
      catalogId: id && knownIds.has(id) ? id : null,
      confidence,
    });
  }
  return { items, note: text(obj.note) };
}

/** One row of the review list. `per100` makes changing the grams rescale everything. */
export interface ReviewItem {
  key: string;
  name: string;
  portion: string;
  grams: number;
  per100: Macros;
  /** Local food id when the values come from the local list; null for Claude's own estimate. */
  catalogId: string | null;
  confidence: Confidence;
  include: boolean;
}

/** Per-100 g values from a whole-portion estimate. */
export function per100From(macros: Macros, grams: number): Macros {
  if (grams <= 0) return ZERO_MACROS;
  const f = 100 / grams;
  return { kcal: macros.kcal * f, proteinG: macros.proteinG * f, carbsG: macros.carbsG * f, fatG: macros.fatG * f, fiberG: macros.fiberG * f };
}

/**
 * Builds the review list. `localPer100` returns the local list's values for a catalogue id; when
 * it has them they win over Claude's guess, because they come from composition tables.
 */
export function toReviewItems(estimate: PhotoEstimate, localPer100: (id: string) => Macros | undefined): ReviewItem[] {
  return estimate.items.map((item, i) => {
    const local = item.catalogId ? localPer100(item.catalogId) : undefined;
    return {
      key: `${i}:${item.name}`,
      name: item.name,
      portion: item.portion,
      grams: item.grams,
      per100: local ?? per100From(item.macros, item.grams),
      catalogId: local ? item.catalogId : null,
      confidence: item.confidence,
      include: true,
    };
  });
}

export function itemMacros(item: ReviewItem): Macros {
  return scale(item.per100, item.grams);
}

/** Totals of the items still ticked. */
export function reviewTotals(items: readonly ReviewItem[]): Macros {
  return items.filter((i) => i.include).reduce((sum, i) => addMacros(sum, itemMacros(i)), ZERO_MACROS);
}

/**
 * Id for a food Claude estimated that isn't in the local list. The same dish name gets the same
 * id, so a dish photographed often shows up once in search, with the latest estimate.
 */
export function aiFoodId(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `ai:${slug || 'item'}`;
}

/**
 * The local food list as Claude sees it: one "id | name" line per food, sorted so the text is
 * identical from one photo to the next (which is what lets the API cache it).
 */
export function catalogText(foods: readonly { id: string; name: string }[]): string {
  return [...foods]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((f) => `${f.id} | ${f.name}`)
    .join('\n');
}

/**
 * The words sent with a request. Two kinds of request share one prompt:
 * - a meal photo, split into every item on the plate;
 * - one food of your own that search couldn't find ("my mum's thepla"), described by name and
 *   optionally photographed. It comes back as a single item under the name you typed, so it is
 *   saved under that name and turns up in search next time.
 */
export function estimateRequestText(input: { hint: string; foodName?: string; hasPhoto: boolean }): string {
  const hint = input.hint.trim();
  const name = input.foodName?.trim();
  if (!name) return hint ? `My note: ${hint}` : 'Estimate this meal.';
  const portion = input.hasPhoto ? 'the portion in the photo' : 'one typical serving';
  const lines = [
    `Add one food to my list: "${name}". It is not in my food list, so leave catalog_id empty.`,
    `Return exactly one item, named "${name}", and estimate ${portion}.`,
  ];
  if (hint) lines.push(`My note: ${hint}`);
  return lines.join('\n');
}
