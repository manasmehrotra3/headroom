/**
 * Pure grocery-list helpers: stable item keys for persistence, aisle grouping for Indian
 * vegetarian home cooking, and plain-text formatting for sharing.
 */
import type { GroceryLine } from './mealPlan';

export const GROCERY_AISLES = [
  { id: 'produce', label: 'Produce' },
  { id: 'protein_dairy', label: 'Dairy, eggs & protein' },
  { id: 'grains_dals', label: 'Dals, grains & batters' },
  { id: 'nuts_seeds', label: 'Nuts & seeds' },
  { id: 'pantry_other', label: 'Pantry & other' },
] as const;

export type GroceryAisle = (typeof GROCERY_AISLES)[number]['id'];

export interface GroceryEntry extends GroceryLine {
  key: string;
  aisle: GroceryAisle;
  checked: boolean;
}

export interface AisleGroup {
  aisle: GroceryAisle;
  label: string;
  items: GroceryEntry[];
  checkedCount: number;
}

const PRODUCE_TERMS = [
  'apple', 'banana', 'bhindi', 'capsicum', 'carrot', 'cauliflower', 'coconut',
  'coriander', 'cucumber', 'eggplant', 'baingan', 'fruit', 'green peas', 'lauki',
  'lemon', 'methi', 'mixed vegetables', 'mushroom', 'onion', 'pomegranate',
  'potato', 'spinach', 'sweet corn', 'tomato', 'ginger', 'garlic', 'chilli',
  'broccoli', 'cabbage', 'palak', 'greens', 'berries', 'avocado', 'pepper',
];

const PROTEIN_DAIRY_TERMS = [
  'butter', 'curd', 'yogurt', 'yoghurt', 'egg', 'milk', 'paneer', 'edamame',
  'protein bar', 'whey', 'soya', 'soy', 'tempeh', 'tofu', 'cheese', 'ghee',
  'buttermilk', 'chaas', 'skyr', 'kefir',
];

const GRAINS_DALS_TERMS = [
  'atta', 'bajra', 'besan', 'rice', 'dal', 'daliya', 'batter', 'flour',
  'chana', 'jowar', 'lobia', 'matki', 'millet', 'oats', 'poha', 'quinoa',
  'ragi', 'rajma', 'rava', 'suji', 'sattu', 'moong', 'urad', 'toor', 'masoor',
  'bread', 'roti', 'chapati', 'vermicelli', 'semolina', 'lentil', 'bean',
  'chickpea', 'makhana',
];

const NUTS_SEEDS_TERMS = [
  'almond', 'chia', 'flax', 'peanut', 'walnut', 'cashew', 'pistachio',
  'sesame', 'pumpkin seed', 'sunflower seed', 'hemp', 'seed', 'nut',
];

/** Stable persistence key for one grocery line. */
export function groceryItemKey(line: Pick<GroceryLine, 'item' | 'unit'>): string {
  return `${line.item.trim().toLowerCase()}|${line.unit.trim().toLowerCase()}`;
}

/** Assigns a grocery item to a store aisle using keyword rules tailored to Indian groceries. */
export function aisleForGroceryItem(itemName: string): GroceryAisle {
  const lower = itemName.trim().toLowerCase();
  // Check more specific matches first (e.g., "roasted soya nuts" -> protein, "roasted chana" -> dals).
  if (lower.includes('soya') || lower.includes('soy ')) return 'protein_dairy';
  if (lower.includes('peanut butter')) return 'nuts_seeds';
  if (PROTEIN_DAIRY_TERMS.some((term) => lower.includes(term))) return 'protein_dairy';
  if (PRODUCE_TERMS.some((term) => lower.includes(term))) return 'produce';
  if (NUTS_SEEDS_TERMS.some((term) => lower.includes(term))) return 'nuts_seeds';
  if (GRAINS_DALS_TERMS.some((term) => lower.includes(term))) return 'grains_dals';
  return 'pantry_other';
}

export function formatGroceryQty(qty: number, unit: string): string {
  const rounded = Math.round(qty * 10) / 10;
  if (unit === 'pc') return `${rounded}`;
  if (unit === 'slice') return `${rounded} ${rounded === 1 ? 'slice' : 'slices'}`;
  return `${rounded} ${unit}`;
}

/** Groups grocery lines by store aisle, keeping alphabetical order within each aisle. */
export function groupGroceryByAisle(lines: readonly GroceryLine[], checkedKeys: ReadonlySet<string>): AisleGroup[] {
  const buckets = new Map<GroceryAisle, GroceryEntry[]>();
  for (const aisle of GROCERY_AISLES) buckets.set(aisle.id, []);

  for (const line of lines) {
    const key = groceryItemKey(line);
    const aisle = aisleForGroceryItem(line.item);
    buckets.get(aisle)!.push({ ...line, key, aisle, checked: checkedKeys.has(key) });
  }

  return GROCERY_AISLES.flatMap(({ id, label }) => {
    const items = buckets.get(id)!.sort((a, b) => a.item.localeCompare(b.item));
    if (items.length === 0) return [];
    const checkedCount = items.filter((item) => item.checked).length;
    return [{ aisle: id, label, items, checkedCount }];
  });
}

/** Builds a clean shareable text list of unchecked items (or all items if everything is ticked). */
export function formatGroceryShareText(weekLabel: string, groups: readonly AisleGroup[]): string {
  const remaining = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.checked) }))
    .filter((g) => g.items.length > 0);
  const source = remaining.length > 0 ? remaining : groups;
  const header = `Grocery list (${weekLabel})`;
  const sections = source.map(
    (g) => `${g.label}\n${g.items.map((i) => `- ${i.item}: ${formatGroceryQty(i.qty, i.unit)}`).join('\n')}`,
  );
  return [header, ...sections].join('\n\n');
}
