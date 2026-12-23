import {
  comboItemMacros,
  comboTotals,
  scalePlate,
  setItemQuantity,
  sortCombos,
  stripQuantityPrefix,
  suggestComboName,
  type ComboItemDraft,
  type ComboSortable,
} from './combo';

const roti: ComboItemDraft = {
  foodId: 'roti',
  foodName: 'Phulka',
  servingLabel: '1 roti',
  quantity: 2,
  grams: 70,
  per100: { kcal: 297, proteinG: 9.8, carbsG: 61, fatG: 1.5, fiberG: 10 },
};

const dal: ComboItemDraft = {
  foodId: 'dal',
  foodName: 'Dal Tadka',
  servingLabel: '1 katori',
  quantity: 1,
  grams: 180,
  per100: { kcal: 120, proteinG: 6.5, carbsG: 15, fatG: 3.5, fiberG: 4 },
};

describe('stripQuantityPrefix', () => {
  it('removes leading multiplier written by food_logs', () => {
    expect(stripQuantityPrefix('2 × 1 roti')).toBe('1 roti');
    expect(stripQuantityPrefix('1.5 x 1 katori')).toBe('1 katori');
    expect(stripQuantityPrefix('1 × 2 phulkas')).toBe('2 phulkas');
  });

  it('keeps plain serving labels unchanged', () => {
    expect(stripQuantityPrefix('1 katori')).toBe('1 katori');
    expect(stripQuantityPrefix('100 g')).toBe('100 g');
  });
});

describe('comboTotals & scaling', () => {
  it('sums only included items', () => {
    const all = comboTotals([roti, dal]);
    const onlyRoti = comboTotals([roti, { ...dal, include: false }]);
    expect(Math.round(all.kcal)).toBe(Math.round(comboItemMacros(roti).kcal + comboItemMacros(dal).kcal));
    expect(Math.round(onlyRoti.kcal)).toBe(Math.round(comboItemMacros(roti).kcal));
  });

  it('scales grams linearly when quantity changes', () => {
    const threeRotis = setItemQuantity(roti, 3);
    expect(threeRotis.quantity).toBe(3);
    expect(threeRotis.grams).toBe(105);
  });

  it('scales an entire plate by factor', () => {
    const bigger = scalePlate([roti, dal], 1.5);
    expect(bigger[0].quantity).toBe(3);
    expect(bigger[0].grams).toBe(105);
    expect(bigger[1].quantity).toBe(1.5);
    expect(bigger[1].grams).toBe(270);
  });
});

describe('suggestComboName', () => {
  it('builds readable names for 0, 1, 2, and 3+ items', () => {
    expect(suggestComboName([])).toBe('Saved plate');
    expect(suggestComboName(['Poha'])).toBe('Poha');
    expect(suggestComboName(['Phulka', 'Dal Tadka'])).toBe('Phulka + Dal Tadka');
    expect(suggestComboName(['Phulka', 'Dal Tadka', 'Bhindi', 'Curd'])).toBe('Phulka + Dal Tadka + 2 more');
  });
});

describe('sortCombos', () => {
  const baseDate = new Date('2026-12-20T12:00:00Z');
  const combos: ComboSortable[] = [
    { id: 1, name: 'Dinner thali', defaultSlot: 'dinner', useCount: 10, lastUsedAt: baseDate, createdAt: baseDate },
    { id: 2, name: 'Lunch bowl', defaultSlot: 'lunch', useCount: 2, lastUsedAt: baseDate, createdAt: baseDate },
    { id: 3, name: 'Shake', defaultSlot: null, useCount: 6, lastUsedAt: new Date('2026-12-21T12:00:00Z'), createdAt: baseDate },
    { id: 4, name: 'Lunch dal rice', defaultSlot: 'lunch', useCount: 5, lastUsedAt: baseDate, createdAt: baseDate },
  ];

  it('prioritizes matching meal slot, then use count, then recency', () => {
    const forLunch = sortCombos(combos, 'lunch');
    expect(forLunch.map((c) => c.id)).toEqual([4, 2, 1, 3]);
  });

  it('sorts purely by use count and recency when no slot is specified', () => {
    const all = sortCombos(combos);
    expect(all.map((c) => c.id)).toEqual([1, 3, 4, 2]);
  });
});
