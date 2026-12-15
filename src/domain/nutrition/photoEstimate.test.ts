import { aiFoodId, catalogText, estimateRequestText, itemMacros, parsePhotoEstimate, per100From, reviewTotals, toReviewItems } from './photoEstimate';
import type { Macros } from './types';

const reply = (items: unknown[], note = 'Oil is a guess.') => ({ items, note });
const item = (over: Record<string, unknown> = {}) => ({
  name: 'Phulka',
  portion: '2 phulka',
  grams: 70,
  kcal: 210,
  protein_g: 7,
  carbs_g: 42,
  fat_g: 1.5,
  fiber_g: 6,
  catalog_id: '',
  confidence: 'high',
  ...over,
});

describe('parsePhotoEstimate', () => {
  it('reads a normal reply', () => {
    const est = parsePhotoEstimate(reply([item()]), new Set());
    expect(est.note).toBe('Oil is a guess.');
    expect(est.items).toEqual([
      { name: 'Phulka', portion: '2 phulka', grams: 70, macros: { kcal: 210, proteinG: 7, carbsG: 42, fatG: 1.5, fiberG: 6 }, catalogId: null, confidence: 'high' },
    ]);
  });

  it('keeps a catalogue id only when that food exists locally', () => {
    const known = new Set(['dal_tadka']);
    const est = parsePhotoEstimate(reply([item({ catalog_id: 'dal_tadka' }), item({ catalog_id: 'made_up' })]), known);
    expect(est.items.map((i) => i.catalogId)).toEqual(['dal_tadka', null]);
  });

  it('drops nameless or weightless items and caps absurd weights', () => {
    const est = parsePhotoEstimate(reply([item({ name: '  ' }), item({ grams: 0 }), item({ grams: -5 }), item({ grams: 99999 })]), new Set());
    expect(est.items).toHaveLength(1);
    expect(est.items[0].grams).toBe(2000);
  });

  it('treats bad numbers as zero and an unknown confidence as medium', () => {
    const est = parsePhotoEstimate(reply([item({ kcal: -10, fat_g: 'lots', confidence: 'sure' })]), new Set());
    expect(est.items[0].macros.kcal).toBe(0);
    expect(est.items[0].macros.fatG).toBe(0);
    expect(est.items[0].confidence).toBe('medium');
  });

  it('copes with a reply that has no items at all', () => {
    expect(parsePhotoEstimate({ note: 'No food in this photo.' }, new Set())).toEqual({ items: [], note: 'No food in this photo.' });
    expect(parsePhotoEstimate(null, new Set())).toEqual({ items: [], note: '' });
  });

  it('fills in a portion when Claude leaves it empty', () => {
    expect(parsePhotoEstimate(reply([item({ portion: '' })]), new Set()).items[0].portion).toBe('70 g');
  });
});

describe('review list', () => {
  const dalPer100: Macros = { kcal: 100, proteinG: 5, carbsG: 12, fatG: 3, fiberG: 2 };
  const local = (id: string) => (id === 'dal_tadka' ? dalPer100 : undefined);

  it('uses local values for matched foods and Claude’s estimate otherwise', () => {
    const est = parsePhotoEstimate(reply([item({ name: 'Dal tadka', grams: 150, kcal: 999, catalog_id: 'dal_tadka' }), item()]), new Set(['dal_tadka']));
    const rows = toReviewItems(est, local);
    expect(rows[0].per100).toEqual(dalPer100);
    expect(rows[0].catalogId).toBe('dal_tadka');
    expect(itemMacros(rows[0]).kcal).toBeCloseTo(150);
    expect(rows[1].catalogId).toBeNull();
    expect(itemMacros(rows[1]).kcal).toBeCloseTo(210);
  });

  it('rescales when the grams change and totals only ticked items', () => {
    const rows = toReviewItems(parsePhotoEstimate(reply([item(), item({ name: 'Rice', grams: 150, kcal: 195 })]), new Set()), local);
    rows[0] = { ...rows[0], grams: 140 };
    expect(itemMacros(rows[0]).kcal).toBeCloseTo(420);
    rows[1] = { ...rows[1], include: false };
    expect(reviewTotals(rows).kcal).toBeCloseTo(420);
  });

  it('turns a portion into per-100 g values', () => {
    expect(per100From({ kcal: 50, proteinG: 1, carbsG: 2, fatG: 3, fiberG: 4 }, 50)).toEqual({ kcal: 100, proteinG: 2, carbsG: 4, fatG: 6, fiberG: 8 });
    expect(per100From({ kcal: 50, proteinG: 1, carbsG: 2, fatG: 3, fiberG: 4 }, 0).kcal).toBe(0);
  });
});

describe('ids and catalogue', () => {
  it('gives the same dish the same id', () => {
    expect(aiFoodId('Paneer Butter Masala')).toBe('ai:paneer_butter_masala');
    expect(aiFoodId('  paneer butter-masala! ')).toBe('ai:paneer_butter_masala');
    expect(aiFoodId('???')).toBe('ai:item');
  });

  it('lists the catalogue in a stable order', () => {
    expect(catalogText([{ id: 'rice', name: 'Rice' }, { id: 'atta', name: 'Atta' }])).toBe('atta | Atta\nrice | Rice');
  });
});

describe('request text', () => {
  it('keeps the meal-photo wording', () => {
    expect(estimateRequestText({ hint: '', hasPhoto: true })).toBe('Estimate this meal.');
    expect(estimateRequestText({ hint: ' ate half ', hasPhoto: true })).toBe('My note: ate half');
  });

  it('asks for one named item for a food of your own', () => {
    const text = estimateRequestText({ foodName: ' Mum’s thepla ', hint: 'with ghee', hasPhoto: false });
    expect(text).toContain('Return exactly one item, named "Mum’s thepla"');
    expect(text).toContain('one typical serving');
    expect(text).toContain('leave catalog_id empty');
    expect(text).toContain('My note: with ghee');
    expect(estimateRequestText({ foodName: 'Thepla', hint: '', hasPhoto: true })).toContain('the portion in the photo');
  });
});
