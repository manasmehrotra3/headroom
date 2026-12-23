import {
  colors,
  elevation,
  FONT_PAIRS,
  fontPair,
  gradient,
  setColorScheme,
  setSystemColors, wallpaperPreview,
  setTheme,
  THEME_PALETTES,
  themeKey,
  themedStyles,
  themePalette,
  typeface,
} from './theme';

/** Puts the app back on its default theme, so test order never matters. */
afterEach(() => setTheme({ scheme: 'dark', palette: 'ocean', fontPair: 'system' }));

describe('setColorScheme', () => {
  it('swaps the palette in place, so screens holding the imported object see the new colors', () => {
    const held = colors;
    const darkBackground = colors.background;

    setColorScheme('light');

    expect(colors).toBe(held);
    expect(colors.background).not.toBe(darkBackground);
    expect(gradient.bottom).toBe(colors.background);
    expect(elevation.shadowOpacity).toBeLessThan(0.45);
  });

  it('restores every token when switching back', () => {
    const dark = { ...colors };
    setColorScheme('light');
    setColorScheme('dark');
    expect({ ...colors }).toEqual(dark);
  });

  it('defines the same tokens across every curated palette in both schemes', () => {
    const baselineTokens = Object.keys(colors).sort();
    for (const p of THEME_PALETTES) {
      for (const scheme of ['dark', 'light'] as const) {
        setTheme({ scheme, palette: p.id });
        expect(Object.keys(colors).sort()).toEqual(baselineTokens);
        expect(gradient.bottom).toBe(colors.background);
        expect(Object.values(colors).every((value) => typeof value === 'string' && value.length > 0)).toBe(true);
      }
    }
  });
});

describe('setTheme palettes and font pairings', () => {
  it('switches palette and fontPair and updates themeKey', () => {
    const oceanPrimary = colors.primary;
    setTheme({ palette: 'forest', fontPair: 'editorial' });

    expect(themePalette()).toBe('forest');
    expect(fontPair()).toBe('editorial');
    expect(colors.primary).not.toBe(oceanPrimary);
    expect(themeKey()).toBe('dark:forest:editorial');
    expect(typeface('display').fontFamily).toBe('Fraunces_700Bold');
    expect(typeface('display').fontWeight).toBeUndefined();
    expect(typeface('body').fontFamily).toBe('DMSans_400Regular');
  });

  it('returns system weights without fontFamily on system font pair', () => {
    for (const pair of FONT_PAIRS) {
      setTheme({ fontPair: pair.id });
      const spec = typeface('display');
      if (pair.id === 'system') {
        expect(spec.fontFamily).toBeUndefined();
        expect(spec.fontWeight).toBe('800');
      } else {
        expect(typeof spec.fontFamily).toBe('string');
        expect(spec.fontWeight).toBeUndefined();
      }
    }
  });
});

describe('themedStyles', () => {
  it('rebuilds after a scheme, palette or font switch', () => {
    const styles = themedStyles(() => ({
      card: { backgroundColor: colors.surface },
      title: { ...typeface('display') },
    }));
    const inDark = styles.card.backgroundColor;

    setColorScheme('light');
    expect(styles.card.backgroundColor).not.toBe(inDark);

    setTheme({ palette: 'terracotta', fontPair: 'athletic' });
    expect(styles.card.backgroundColor).toBe(colors.surface);
    expect(styles.title.fontFamily).toBe('SpaceGrotesk_700Bold');
  });

  it('is lazy: the factory only runs once per theme version, however often styles are read', () => {
    let built = 0;
    const styles = themedStyles(() => {
      built += 1;
      return { row: { gap: 8 } };
    });
    expect(built).toBe(0);

    styles.row;
    styles.row;
    expect(built).toBe(1);

    setColorScheme('light');
    styles.row;
    expect(built).toBe(2);
  });
});

describe('Wallpaper palette', () => {
  it('rejects incomplete palettes and uses Ocean on unsupported devices', () => {
    expect(setSystemColors(['#ff0000'])).toBe(false);
    expect(wallpaperPreview('dark')).toBeNull();
    setTheme({ palette: 'wallpaper' });
    expect(themePalette()).toBe('ocean');
  });

  it('uses distinct light and dark tones and refreshes only when changed', () => {
    const tones = Array.from({ length: 18 }, (_, i) => '#' + String(i).padStart(6, '0'));
    expect(setSystemColors(tones)).toBe(true);
    expect(setSystemColors(tones)).toBe(false);
    setTheme({ palette: 'wallpaper', scheme: 'dark' });
    expect(colors.primary).toBe(tones[1]);
    expect(colors.onPrimary).toBe(tones[4]);
    setColorScheme('light');
    expect(colors.tertiary).toBe(tones[14]);
    expect(gradient.bottom).toBe(colors.background);
    const key = themeKey();
    tones[2] = '#AABBCC';
    expect(setSystemColors(tones)).toBe(true);
    expect(themeKey()).not.toBe(key);
    expect(colors.primary).toBe('#AABBCC');
  });
});
