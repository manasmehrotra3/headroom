import {
  aisleForGroceryItem,
  formatGroceryQty,
  formatGroceryShareText,
  groceryItemKey,
  groupGroceryByAisle,
} from './grocery';

describe('aisleForGroceryItem', () => {
  it('routes Indian vegetarian staples into sensible store aisles', () => {
    expect(aisleForGroceryItem('Spinach')).toBe('produce');
    expect(aisleForGroceryItem('Bhindi')).toBe('produce');
    expect(aisleForGroceryItem('Paneer')).toBe('protein_dairy');
    expect(aisleForGroceryItem('Greek yogurt')).toBe('protein_dairy');
    expect(aisleForGroceryItem('Roasted soya nuts')).toBe('protein_dairy');
    expect(aisleForGroceryItem('Moong dal')).toBe('grains_dals');
    expect(aisleForGroceryItem('Dosa batter')).toBe('grains_dals');
    expect(aisleForGroceryItem('Ragi flour')).toBe('grains_dals');
    expect(aisleForGroceryItem('Almonds')).toBe('nuts_seeds');
    expect(aisleForGroceryItem('Peanut butter')).toBe('nuts_seeds');
    expect(aisleForGroceryItem('Mystery spice mix')).toBe('pantry_other');
  });
});

describe('groupGroceryByAisle', () => {
  it('groups items by aisle, counts checked entries, and omits empty aisles', () => {
    const lines = [
      { item: 'Spinach', qty: 200, unit: 'g' },
      { item: 'Paneer', qty: 400, unit: 'g' },
      { item: 'Almonds', qty: 100, unit: 'g' },
      { item: 'Tomato', qty: 4, unit: 'pc' },
    ];
    const checked = new Set([groceryItemKey({ item: 'Spinach', unit: 'g' })]);
    const groups = groupGroceryByAisle(lines, checked);

    expect(groups.map((g) => g.aisle)).toEqual(['produce', 'protein_dairy', 'nuts_seeds']);
    expect(groups[0].checkedCount).toBe(1);
    expect(groups[0].items.map((i) => i.item)).toEqual(['Spinach', 'Tomato']);
    expect(groups[0].items[0].checked).toBe(true);
    expect(groups[0].items[1].checked).toBe(false);
  });
});

describe('formatGroceryShareText', () => {
  it('shares only remaining unchecked items when some are ticked', () => {
    const lines = [
      { item: 'Spinach', qty: 200, unit: 'g' },
      { item: 'Paneer', qty: 400, unit: 'g' },
    ];
    const checked = new Set([groceryItemKey({ item: 'Spinach', unit: 'g' })]);
    const text = formatGroceryShareText('Dec 21', groupGroceryByAisle(lines, checked));

    expect(text).toContain('Grocery list (Dec 21)');
    expect(text).not.toContain('Spinach');
    expect(text).toContain('Paneer: 400 g');
    expect(formatGroceryQty(1, 'slice')).toBe('1 slice');
    expect(formatGroceryQty(2, 'slice')).toBe('2 slices');
    expect(formatGroceryQty(3, 'pc')).toBe('3');
  });
});
