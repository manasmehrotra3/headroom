/**
 * Pure domain helpers for saved meal combos (reusable multi-item plates).
 * Keeps portion math, naming, sorting, and serving-label normalization deterministic and testable.
 */
import { addMacros, scale, ZERO_MACROS, type LogSlot, type Macros } from './types';

export interface ComboItemDraft {
  foodId: string;
  foodName: string;
  /** Base household unit label without a leading quantity multiplier, e.g. "1 roti" or "1 katori". */
  servingLabel: string;
  quantity: number;
  grams: number;
  per100: Macros;
  include?: boolean;
}

export interface ComboSortable {
  id: number;
  name: string;
  defaultSlot: LogSlot | null;
  useCount: number;
  lastUsedAt: Date | null;
  createdAt: Date;
}

/**
 * Removes a leading quantity prefix that `food_logs` writes (e.g. "2 × 1 roti" -> "1 roti")
 * so re-logging a saved combo item does not produce "2 × 2 × 1 roti".
 */
export function stripQuantityPrefix(label: string): string {
  return label.trim().replace(/^\d+(?:\.\d+)?\s*[×x]\s*/i, '').trim() || label.trim();
}

/** Macros for a single combo item at its current gram weight. */
export function comboItemMacros(item: Pick<ComboItemDraft, 'grams' | 'per100'>): Macros {
  return scale(item.per100, Math.max(0, item.grams));
}

/** Combined macros for all included items in a combo. */
export function comboTotals(items: readonly ComboItemDraft[]): Macros {
  return items
    .filter((i) => i.include !== false)
    .reduce((sum, item) => addMacros(sum, comboItemMacros(item)), ZERO_MACROS);
}

/**
 * Scales a combo item's grams proportionally when its household quantity changes,
 * preserving the implied grams-per-unit.
 */
export function setItemQuantity<T extends Pick<ComboItemDraft, 'quantity' | 'grams'>>(item: T, nextQuantity: number): T {
  const safeNext = Math.max(0.25, Math.round(nextQuantity * 4) / 4);
  const unitGrams = item.quantity > 0 ? item.grams / item.quantity : item.grams;
  return {
    ...item,
    quantity: safeNext,
    grams: Math.max(1, Math.round(unitGrams * safeNext)),
  };
}

/**
 * Scales an entire plate by a factor (e.g. 0.75, 1, 1.25, 1.5) from its saved baseline items.
 */
export function scalePlate<T extends Pick<ComboItemDraft, 'quantity' | 'grams'>>(baseItems: readonly T[], factor: number): T[] {
  const safeFactor = Math.max(0.25, factor);
  return baseItems.map((item) => ({
    ...item,
    quantity: Math.max(0.25, Math.round(item.quantity * safeFactor * 4) / 4),
    grams: Math.max(1, Math.round(item.grams * safeFactor)),
  }));
}

/**
 * Builds a concise default combo name from a list of dish names so saving a plate
 * from a Claude photo or logged meal takes one tap.
 */
export function suggestComboName(names: readonly string[]): string {
  const cleaned = names.map((n) => n.trim()).filter(Boolean);
  if (cleaned.length === 0) return 'Saved plate';
  if (cleaned.length === 1) return cleaned[0];
  if (cleaned.length === 2) return `${cleaned[0]} + ${cleaned[1]}`;
  return `${cleaned[0]} + ${cleaned[1]} + ${cleaned.length - 2} more`;
}

/**
 * Ranks saved combos for a given meal slot:
 * 1. Combos matching `preferredSlot` come first (when a slot is provided)
 * 2. Higher `useCount`
 * 3. More recently used, then more recently created
 */
export function sortCombos<T extends ComboSortable>(combos: readonly T[], preferredSlot?: LogSlot): T[] {
  return [...combos].sort((a, b) => {
    if (preferredSlot) {
      const aMatch = a.defaultSlot === preferredSlot ? 1 : 0;
      const bMatch = b.defaultSlot === preferredSlot ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
    }
    if (a.useCount !== b.useCount) return b.useCount - a.useCount;
    const aRecent = a.lastUsedAt?.getTime() ?? a.createdAt.getTime();
    const bRecent = b.lastUsedAt?.getTime() ?? b.createdAt.getTime();
    if (aRecent !== bRecent) return bRecent - aRecent;
    return a.name.localeCompare(b.name);
  });
}
