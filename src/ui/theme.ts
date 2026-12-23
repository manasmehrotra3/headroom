/**
 * Material 3 Expressive (Compose M3 1.5.0) theme tokens:
 * - 5 curated Material You tonal palettes (Ocean, Forest, Terracotta, Iris, Graphite), each with
 *   a dark and a light scheme plus matching top-wash gradients.
 * - 4 curated typography pairings (System, Expressive, Editorial, Athletic) via `typeface(role)`.
 *
 * `colors`, `gradient` and `elevation` are live objects: switching scheme, palette or font pair
 * swaps their values in place and bumps the internal version so `themedStyles` proxies rebuild
 * lazily on the next read.
 */
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

/** What the user picked in Settings. `system` follows the phone. */
export type ThemeMode = 'system' | 'light' | 'dark';
/** The scheme actually being painted. */
export type ColorScheme = 'light' | 'dark';
/** Curated Material You color palettes. */
export type ThemePalette = 'ocean' | 'forest' | 'terracotta' | 'iris' | 'graphite' | 'wallpaper';
/** Curated display + body typography combinations. */
export type FontPair = 'system' | 'expressive' | 'editorial' | 'athletic';
/** Semantic typography roles mapped to either system weights or loaded Google Font families. */
export type TypeRole = 'display' | 'title' | 'heading' | 'body' | 'bodyMedium' | 'bodyBold' | 'label' | 'metric';

interface Palette {
  background: string;
  surfaceLowest: string;
  surfaceLow: string;
  surface: string;
  surfaceRaised: string;
  surfaceHigh: string;
  surfaceHighest: string;
  sheet: string;
  toolbar: string;
  outline: string;
  outlineVariant: string;
  border: string;
  text: string;
  onSurface: string;
  textDim: string;
  onSurfaceVariant: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  accentDim: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  info: string;
  success: string;
  successContainer: string;
  onSuccessContainer: string;
  warning: string;
  warningSoft: string;
  warningContainer: string;
  onWarningContainer: string;
  danger: string;
  dangerSoft: string;
  error: string;
  errorContainer: string;
  onErrorContainer: string;
  sportRun: string;
  sportCycling: string;
  sportSwim: string;
  scrim: string;
  scrimSoft: string;
  trackOnContainer: string;
}

interface Gradient {
  top: string;
  middle: string;
  bottom: string;
  glow: string;
  heightFraction: number;
}

interface PaletteBundle {
  dark: Palette;
  light: Palette;
  darkGradient: Gradient;
  lightGradient: Gradient;
}

const DARK_SHARED = {
  success: '#7ADFA0',
  successContainer: '#14492E',
  onSuccessContainer: '#BDF8CE',
  warning: '#F4C96B',
  warningSoft: '#4A380B',
  warningContainer: '#4A380B',
  onWarningContainer: '#FFE099',
  danger: '#FFB4AB',
  dangerSoft: '#690005',
  error: '#FFB4AB',
  errorContainer: '#690005',
  onErrorContainer: '#FFDAD6',
  // Checked as a set for color-blind separation across all dark palettes.
  sportRun: '#3D9BE0',
  sportCycling: '#D9772B',
  sportSwim: '#D45C9E',
  scrim: 'rgba(0, 0, 0, 0.6)',
  scrimSoft: 'rgba(0, 0, 0, 0.24)',
  trackOnContainer: 'rgba(255, 255, 255, 0.16)',
} as const;

const LIGHT_SHARED = {
  success: '#0F6B40',
  successContainer: '#A6F2C6',
  onSuccessContainer: '#002111',
  warning: '#7A5900',
  warningSoft: '#FFDF9E',
  warningContainer: '#FFDF9E',
  onWarningContainer: '#261A00',
  danger: '#BA1A1A',
  dangerSoft: '#FFDAD6',
  error: '#BA1A1A',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#410002',
  // Checked as a set for color-blind separation across all light palettes.
  sportRun: '#1F78C1',
  sportCycling: '#C2620E',
  sportSwim: '#B03A7E',
  scrim: 'rgba(0, 0, 0, 0.32)',
  scrimSoft: 'rgba(0, 0, 0, 0.12)',
  trackOnContainer: 'rgba(0, 0, 0, 0.12)',
} as const;

const PALETTES: Record<Exclude<ThemePalette, 'wallpaper'>, PaletteBundle> = {
  ocean: {
    dark: {
      ...DARK_SHARED,
      background: '#101418',
      surfaceLowest: '#0B0E12',
      surfaceLow: '#171C22',
      surface: '#1D232A',
      surfaceRaised: '#272E36',
      surfaceHigh: '#272E36',
      surfaceHighest: '#323A43',
      sheet: '#171C22',
      toolbar: '#232B34',
      outline: '#8A94A0',
      outlineVariant: '#3E4854',
      border: 'rgba(144, 205, 255, 0.10)',
      text: '#E1E7EF',
      onSurface: '#E1E7EF',
      textDim: '#BAC4D0',
      onSurfaceVariant: '#BAC4D0',
      primary: '#90CDFF',
      onPrimary: '#00344F',
      primaryContainer: '#004B70',
      onPrimaryContainer: '#CBE6FF',
      accent: '#90CDFF',
      accentText: '#00344F',
      accentSoft: '#004B70',
      accentDim: '#4DA3E0',
      secondary: '#B8C8D8',
      onSecondary: '#223240',
      secondaryContainer: '#394857',
      onSecondaryContainer: '#D2E4F7',
      tertiary: '#D6BEE5',
      onTertiary: '#3A2947',
      tertiaryContainer: '#523F60',
      onTertiaryContainer: '#F2DAFF',
      info: '#D6BEE5',
    },
    light: {
      ...LIGHT_SHARED,
      background: '#F7F9FC',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F1F4F9',
      surface: '#EBEFF5',
      surfaceRaised: '#E4E9F0',
      surfaceHigh: '#E4E9F0',
      surfaceHighest: '#DDE3EB',
      sheet: '#F1F4F9',
      toolbar: '#FFFFFF',
      outline: '#72777F',
      outlineVariant: '#C2C7CF',
      border: 'rgba(0, 77, 122, 0.12)',
      text: '#191C20',
      onSurface: '#191C20',
      textDim: '#43474E',
      onSurfaceVariant: '#43474E',
      primary: '#00629D',
      onPrimary: '#FFFFFF',
      primaryContainer: '#CFE5FF',
      onPrimaryContainer: '#001D34',
      accent: '#00629D',
      accentText: '#FFFFFF',
      accentSoft: '#CFE5FF',
      accentDim: '#2C7CB5',
      secondary: '#51606F',
      onSecondary: '#FFFFFF',
      secondaryContainer: '#D5E4F7',
      onSecondaryContainer: '#0E1D2A',
      tertiary: '#67548B',
      onTertiary: '#FFFFFF',
      tertiaryContainer: '#EBDDFF',
      onTertiaryContainer: '#230F46',
      info: '#67548B',
    },
    darkGradient: { top: '#182A3B', middle: '#131C26', bottom: '#101418', glow: '#1E3C56', heightFraction: 0.45 },
    lightGradient: { top: '#DCE9F7', middle: '#EDF2F9', bottom: '#F7F9FC', glow: '#C6DEF5', heightFraction: 0.45 },
  },

  forest: {
    dark: {
      ...DARK_SHARED,
      background: '#0F1512',
      surfaceLowest: '#0A0F0C',
      surfaceLow: '#161E1A',
      surface: '#1C2520',
      surfaceRaised: '#25302A',
      surfaceHigh: '#25302A',
      surfaceHighest: '#303C35',
      sheet: '#161E1A',
      toolbar: '#212C26',
      outline: '#89948C',
      outlineVariant: '#3F4B43',
      border: 'rgba(138, 214, 167, 0.11)',
      text: '#E0E7E2',
      onSurface: '#E0E7E2',
      textDim: '#B9C7BE',
      onSurfaceVariant: '#B9C7BE',
      primary: '#8AD6A7',
      onPrimary: '#00391F',
      primaryContainer: '#0F5232',
      onPrimaryContainer: '#BDF4CE',
      accent: '#8AD6A7',
      accentText: '#00391F',
      accentSoft: '#0F5232',
      accentDim: '#4CA673',
      secondary: '#B5CCB9',
      onSecondary: '#203527',
      secondaryContainer: '#364B3D',
      onSecondaryContainer: '#D1E8D5',
      tertiary: '#DFC58D',
      onTertiary: '#3D2F09',
      tertiaryContainer: '#56451B',
      onTertiaryContainer: '#FCE1A7',
      info: '#DFC58D',
    },
    light: {
      ...LIGHT_SHARED,
      background: '#F5FAF6',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#EEF4EF',
      surface: '#E7EFE9',
      surfaceRaised: '#DFE9E2',
      surfaceHigh: '#DFE9E2',
      surfaceHighest: '#D6E2DA',
      sheet: '#EEF4EF',
      toolbar: '#FFFFFF',
      outline: '#6F7972',
      outlineVariant: '#BFCAC2',
      border: 'rgba(20, 102, 58, 0.12)',
      text: '#171D19',
      onSurface: '#171D19',
      textDim: '#404943',
      onSurfaceVariant: '#404943',
      primary: '#196B42',
      onPrimary: '#FFFFFF',
      primaryContainer: '#B7F0C9',
      onPrimaryContainer: '#002110',
      accent: '#196B42',
      accentText: '#FFFFFF',
      accentSoft: '#B7F0C9',
      accentDim: '#31855B',
      secondary: '#4E6354',
      onSecondary: '#FFFFFF',
      secondaryContainer: '#D0E8D5',
      onSecondaryContainer: '#0B1F14',
      tertiary: '#755B1E',
      onTertiary: '#FFFFFF',
      tertiaryContainer: '#FDE1A0',
      onTertiaryContainer: '#261A00',
      info: '#755B1E',
    },
    darkGradient: { top: '#173023', middle: '#122019', bottom: '#0F1512', glow: '#1E4631', heightFraction: 0.45 },
    lightGradient: { top: '#D8EFE0', middle: '#EAF5EE', bottom: '#F5FAF6', glow: '#C0E6CE', heightFraction: 0.45 },
  },

  terracotta: {
    dark: {
      ...DARK_SHARED,
      background: '#171210',
      surfaceLowest: '#110D0B',
      surfaceLow: '#201A17',
      surface: '#28201D',
      surfaceRaised: '#332A26',
      surfaceHigh: '#332A26',
      surfaceHighest: '#3F3530',
      sheet: '#201A17',
      toolbar: '#2D2421',
      outline: '#9C8D86',
      outlineVariant: '#51443E',
      border: 'rgba(255, 181, 154, 0.12)',
      text: '#EFE0DA',
      onSurface: '#EFE0DA',
      textDim: '#D1BEB7',
      onSurfaceVariant: '#D1BEB7',
      primary: '#FFB59A',
      onPrimary: '#561F0B',
      primaryContainer: '#73351F',
      onPrimaryContainer: '#FFDBCE',
      accent: '#FFB59A',
      accentText: '#561F0B',
      accentSoft: '#73351F',
      accentDim: '#DF8361',
      secondary: '#E2BFB2',
      onSecondary: '#412B22',
      secondaryContainer: '#5A4137',
      onSecondaryContainer: '#FFDBCE',
      tertiary: '#C8C4EE',
      onTertiary: '#2F2D52',
      tertiaryContainer: '#46436A',
      onTertiaryContainer: '#E5E1FF',
      info: '#C8C4EE',
    },
    light: {
      ...LIGHT_SHARED,
      background: '#FDF7F4',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F7EFEA',
      surface: '#F1E7E2',
      surfaceRaised: '#EBDFD9',
      surfaceHigh: '#EBDFD9',
      surfaceHighest: '#E4D6CE',
      sheet: '#F7EFEA',
      toolbar: '#FFFFFF',
      outline: '#84736C',
      outlineVariant: '#D5C3BC',
      border: 'rgba(153, 68, 36, 0.12)',
      text: '#221A17',
      onSurface: '#221A17',
      textDim: '#52443E',
      onSurfaceVariant: '#52443E',
      primary: '#9A4526',
      onPrimary: '#FFFFFF',
      primaryContainer: '#FFDBCE',
      onPrimaryContainer: '#380E00',
      accent: '#9A4526',
      accentText: '#FFFFFF',
      accentSoft: '#FFDBCE',
      accentDim: '#B85D3B',
      secondary: '#76574B',
      onSecondary: '#FFFFFF',
      secondaryContainer: '#F7DCD1',
      onSecondaryContainer: '#2B160D',
      tertiary: '#5A558A',
      onTertiary: '#FFFFFF',
      tertiaryContainer: '#E3DFFF',
      onTertiaryContainer: '#171243',
      info: '#5A558A',
    },
    darkGradient: { top: '#352019', middle: '#221714', bottom: '#171210', glow: '#4E2C20', heightFraction: 0.45 },
    lightGradient: { top: '#F6DFD5', middle: '#FBECE6', bottom: '#FDF7F4', glow: '#F2CEBF', heightFraction: 0.45 },
  },

  iris: {
    dark: {
      ...DARK_SHARED,
      background: '#131118',
      surfaceLowest: '#0E0C12',
      surfaceLow: '#1B1822',
      surface: '#221F2A',
      surfaceRaised: '#2D2936',
      surfaceHigh: '#2D2936',
      surfaceHighest: '#383443',
      sheet: '#1B1822',
      toolbar: '#272330',
      outline: '#938E9E',
      outlineVariant: '#484354',
      border: 'rgba(210, 188, 255, 0.11)',
      text: '#E7E2F0',
      onSurface: '#E7E2F0',
      textDim: '#C5BECF',
      onSurfaceVariant: '#C5BECF',
      primary: '#D2BCFF',
      onPrimary: '#3B1E72',
      primaryContainer: '#52368B',
      onPrimaryContainer: '#EADDFF',
      accent: '#D2BCFF',
      accentText: '#3B1E72',
      accentSoft: '#52368B',
      accentDim: '#A688E6',
      secondary: '#CBC2DC',
      onSecondary: '#332D41',
      secondaryContainer: '#494358',
      onSecondaryContainer: '#E7DEF8',
      tertiary: '#9CD5C7',
      onTertiary: '#09382F',
      tertiaryContainer: '#224F45',
      onTertiaryContainer: '#B8F1E3',
      info: '#9CD5C7',
    },
    light: {
      ...LIGHT_SHARED,
      background: '#FAF7FD',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F4EFF9',
      surface: '#EDE7F4',
      surfaceRaised: '#E6DFEE',
      surfaceHigh: '#E6DFEE',
      surfaceHighest: '#DFD7E8',
      sheet: '#F4EFF9',
      toolbar: '#FFFFFF',
      outline: '#7A7585',
      outlineVariant: '#CBC4D4',
      border: 'rgba(103, 78, 167, 0.12)',
      text: '#1D1B22',
      onSurface: '#1D1B22',
      textDim: '#494552',
      onSurfaceVariant: '#494552',
      primary: '#684AA3',
      onPrimary: '#FFFFFF',
      primaryContainer: '#EADDFF',
      onPrimaryContainer: '#23005C',
      accent: '#684AA3',
      accentText: '#FFFFFF',
      accentSoft: '#EADDFF',
      accentDim: '#8162BC',
      secondary: '#625B71',
      onSecondary: '#FFFFFF',
      secondaryContainer: '#E8DEF8',
      onSecondaryContainer: '#1E192B',
      tertiary: '#1F6A5C',
      onTertiary: '#FFFFFF',
      tertiaryContainer: '#B5F0E2',
      onTertiaryContainer: '#00201A',
      info: '#1F6A5C',
    },
    darkGradient: { top: '#271E3B', middle: '#1B1626', bottom: '#131118', glow: '#392A57', heightFraction: 0.45 },
    lightGradient: { top: '#E8DEF8', middle: '#F2ECFA', bottom: '#FAF7FD', glow: '#DBCBF5', heightFraction: 0.45 },
  },

  graphite: {
    dark: {
      ...DARK_SHARED,
      background: '#111315',
      surfaceLowest: '#0B0D0E',
      surfaceLow: '#181B1E',
      surface: '#202428',
      surfaceRaised: '#2A2F34',
      surfaceHigh: '#2A2F34',
      surfaceHighest: '#353B41',
      sheet: '#181B1E',
      toolbar: '#252A2F',
      outline: '#8D939A',
      outlineVariant: '#42484F',
      border: 'rgba(216, 222, 230, 0.10)',
      text: '#E6E9ED',
      onSurface: '#E6E9ED',
      textDim: '#B8BFC7',
      onSurfaceVariant: '#B8BFC7',
      primary: '#D8DEE6',
      onPrimary: '#1A2026',
      primaryContainer: '#363E47',
      onPrimaryContainer: '#EEF2F7',
      accent: '#D8DEE6',
      accentText: '#1A2026',
      accentSoft: '#363E47',
      accentDim: '#9CA6B2',
      secondary: '#BFC6CE',
      onSecondary: '#272D33',
      secondaryContainer: '#3D444B',
      onSecondaryContainer: '#DCE2E9',
      tertiary: '#B5C8D4',
      onTertiary: '#1F333E',
      tertiaryContainer: '#364A55',
      onTertiaryContainer: '#D2E6F2',
      info: '#B5C8D4',
    },
    light: {
      ...LIGHT_SHARED,
      background: '#F7F8FA',
      surfaceLowest: '#FFFFFF',
      surfaceLow: '#F0F2F5',
      surface: '#E8EBEF',
      surfaceRaised: '#E0E4E9',
      surfaceHigh: '#E0E4E9',
      surfaceHighest: '#D7DCE3',
      sheet: '#F0F2F5',
      toolbar: '#FFFFFF',
      outline: '#71767C',
      outlineVariant: '#C2C7CD',
      border: 'rgba(30, 36, 43, 0.12)',
      text: '#16191D',
      onSurface: '#16191D',
      textDim: '#454A50',
      onSurfaceVariant: '#454A50',
      primary: '#2F3842',
      onPrimary: '#FFFFFF',
      primaryContainer: '#D7DFE8',
      onPrimaryContainer: '#11161C',
      accent: '#2F3842',
      accentText: '#FFFFFF',
      accentSoft: '#D7DFE8',
      accentDim: '#525E6B',
      secondary: '#545D66',
      onSecondary: '#FFFFFF',
      secondaryContainer: '#DDE3EA',
      onSecondaryContainer: '#151B21',
      tertiary: '#3D5F6F',
      onTertiary: '#FFFFFF',
      tertiaryContainer: '#CDE6F4',
      onTertiaryContainer: '#091E29',
      info: '#3D5F6F',
    },
    darkGradient: { top: '#23282E', middle: '#181C20', bottom: '#111315', glow: '#313840', heightFraction: 0.45 },
    lightGradient: { top: '#E1E6EC', middle: '#EDF0F4', bottom: '#F7F8FA', glow: '#CFD7E0', heightFraction: 0.45 },
  },
};

let wallpaper: PaletteBundle | undefined;
let wallpaperKey = '';

/** System accent groups in Android tone order 100, 200, 600, 700, 800, 900. */
export function setSystemColors(tones?: string[] | null): boolean {
  if (!tones || tones.length !== 18 || !tones.every((tone) => /^#[a-f0-9]{6}$/i.test(tone))) return false;
  const key = tones.join('');
  if (wallpaperKey === key) return false;
  wallpaperKey = key;
  const makePalette = (dark: boolean): Palette => {
    const base = dark ? PALETTES.graphite.dark : PALETTES.graphite.light;
    const accent = (offset: number) => dark
      ? [tones[offset + 1], tones[offset + 4], tones[offset + 3], tones[offset]]
      : [tones[offset + 2], '#FFFFFF', tones[offset], tones[offset + 5]];
    const [primary, onPrimary, primaryContainer, onPrimaryContainer] = accent(0);
    const [secondary, onSecondary, secondaryContainer, onSecondaryContainer] = accent(6);
    const [tertiary, onTertiary, tertiaryContainer, onTertiaryContainer] = accent(12);
    return {
      ...base, primary, onPrimary, primaryContainer, onPrimaryContainer,
      secondary, onSecondary, secondaryContainer, onSecondaryContainer,
      tertiary, onTertiary, tertiaryContainer, onTertiaryContainer, info: tertiary,
      accent: primary, accentText: onPrimary, accentSoft: primaryContainer, accentDim: primary,
    };
  };
  const dark = makePalette(true);
  const light = makePalette(false);
  wallpaper = {
    dark, light,
    darkGradient: { ...PALETTES.graphite.darkGradient, glow: dark.primaryContainer },
    lightGradient: { ...PALETTES.graphite.lightGradient, glow: light.primaryContainer },
  };
  if (activePalette === 'wallpaper') applyPalette();
  return true;
}

export function wallpaperPreview(mode: ColorScheme) {
  const p = wallpaper?.[mode];
  return p ? [p.background, p.primary, p.tertiary] as const : null;
}

export const THEME_PALETTES: readonly {
  id: ThemePalette;
  label: string;
  description: string;
  preview: { dark: [string, string, string]; light: [string, string, string] };
}[] = [
  {
    id: 'ocean',
    label: 'Ocean',
    description: 'Deep slate, sky blue and soft lilac',
    preview: { dark: ['#101418', '#90CDFF', '#D6BEE5'], light: ['#F7F9FC', '#00629D', '#67548B'] },
  },
  {
    id: 'forest',
    label: 'Forest',
    description: 'Pine shadow, sage green and warm sand',
    preview: { dark: ['#0F1512', '#8AD6A7', '#DFC58D'], light: ['#F5FAF6', '#196B42', '#755B1E'] },
  },
  {
    id: 'terracotta',
    label: 'Terracotta',
    description: 'Warm espresso, sunset clay and periwinkle',
    preview: { dark: ['#171210', '#FFB59A', '#C8C4EE'], light: ['#FDF7F4', '#9A4526', '#5A558A'] },
  },
  {
    id: 'iris',
    label: 'Iris',
    description: 'Night plum, violet mist and seafoam',
    preview: { dark: ['#131118', '#D2BCFF', '#9CD5C7'], light: ['#FAF7FD', '#684AA3', '#1F6A5C'] },
  },
  {
    id: 'graphite',
    label: 'Graphite',
    description: 'Minimal carbon, crisp silver and steel',
    preview: { dark: ['#111315', '#D8DEE6', '#B5C8D4'], light: ['#F7F8FA', '#2F3842', '#3D5F6F'] },
  },
];

export const FONT_PAIRS: readonly {
  id: FontPair;
  label: string;
  description: string;
  sampleTitle: string;
  sampleBody: string;
}[] = [
  {
    id: 'system',
    label: 'System',
    description: 'Native SF Pro / Roboto',
    sampleTitle: 'Morning readiness',
    sampleBody: 'Clean, zero-latency platform typography',
  },
  {
    id: 'expressive',
    label: 'Expressive',
    description: 'Plus Jakarta Sans + Inter',
    sampleTitle: 'Morning readiness',
    sampleBody: 'Geometric headings paired with crisp metric copy',
  },
  {
    id: 'editorial',
    label: 'Editorial',
    description: 'Fraunces + DM Sans',
    sampleTitle: 'Morning readiness',
    sampleBody: 'Warm soft-serif display with friendly modern body',
  },
  {
    id: 'athletic',
    label: 'Athletic',
    description: 'Space Grotesk + IBM Plex',
    sampleTitle: 'Morning readiness',
    sampleBody: 'Punchy technical headlines and sharp telemetry',
  },
];

type FontStyleSpec = Pick<TextStyle, 'fontFamily' | 'fontWeight'>;

const FONT_SPECS: Record<FontPair, Record<TypeRole, FontStyleSpec>> = {
  system: {
    display: { fontWeight: '800' },
    title: { fontWeight: '800' },
    heading: { fontWeight: '700' },
    body: { fontWeight: '400' },
    bodyMedium: { fontWeight: '600' },
    bodyBold: { fontWeight: '700' },
    label: { fontWeight: '700' },
    metric: { fontWeight: '800' },
  },
  expressive: {
    display: { fontFamily: 'PlusJakartaSans_800ExtraBold' },
    title: { fontFamily: 'PlusJakartaSans_700Bold' },
    heading: { fontFamily: 'PlusJakartaSans_700Bold' },
    body: { fontFamily: 'Inter_400Regular' },
    bodyMedium: { fontFamily: 'Inter_600SemiBold' },
    bodyBold: { fontFamily: 'Inter_700Bold' },
    label: { fontFamily: 'Inter_700Bold' },
    metric: { fontFamily: 'PlusJakartaSans_800ExtraBold' },
  },
  editorial: {
    display: { fontFamily: 'Fraunces_700Bold' },
    title: { fontFamily: 'Fraunces_700Bold' },
    heading: { fontFamily: 'Fraunces_600SemiBold' },
    body: { fontFamily: 'DMSans_400Regular' },
    bodyMedium: { fontFamily: 'DMSans_600SemiBold' },
    bodyBold: { fontFamily: 'DMSans_700Bold' },
    label: { fontFamily: 'DMSans_700Bold' },
    metric: { fontFamily: 'DMSans_700Bold' },
  },
  athletic: {
    display: { fontFamily: 'SpaceGrotesk_700Bold' },
    title: { fontFamily: 'SpaceGrotesk_700Bold' },
    heading: { fontFamily: 'SpaceGrotesk_600SemiBold' },
    body: { fontFamily: 'IBMPlexSans_400Regular' },
    bodyMedium: { fontFamily: 'IBMPlexSans_600SemiBold' },
    bodyBold: { fontFamily: 'IBMPlexSans_700Bold' },
    label: { fontFamily: 'IBMPlexSans_700Bold' },
    metric: { fontFamily: 'SpaceGrotesk_700Bold' },
  },
};

/** Shadows have to be much softer on a light canvas to read as elevation rather than dirt. */
const darkElevation = { shadowOpacity: 0.45 };
const lightElevation: typeof darkElevation = { shadowOpacity: 0.16 };

/** Live palette. Values are swapped in place by `setTheme` / `setColorScheme`; never reassign. */
export const colors: Palette = { ...PALETTES.ocean.dark };
export const gradient: Gradient = { ...PALETTES.ocean.darkGradient };
export const elevation = { ...darkElevation };

let scheme: ColorScheme = 'dark';
let activePalette: ThemePalette = 'ocean';
let activeFontPair: FontPair = 'system';
/** Bumped on every switch, so themed stylesheets know to rebuild. */
let version = 0;

/** The scheme currently painted. */
export function colorScheme(): ColorScheme {
  return scheme;
}

/** The active palette id. */
export function themePalette(): ThemePalette {
  return activePalette;
}

/** The active font pairing id. */
export function fontPair(): FontPair {
  return activeFontPair;
}

/** Composite remount key so switching scheme, palette or typography repaints every screen. */
export function themeKey(): string {
  return `${scheme}:${activePalette}:${activeFontPair}` + (activePalette === 'wallpaper' ? wallpaperKey : '');
}

/** Typography style for the current font pairing. Omits fontWeight when a named font file is active. */
export function typeface(role: TypeRole): FontStyleSpec {
  return FONT_SPECS[activeFontPair][role];
}

/** Preview style for a specific font pair (used in Settings to show each pairing in its own face). */
export function previewTypeface(pair: FontPair, role: TypeRole): FontStyleSpec {
  return FONT_SPECS[pair][role];
}

/** Human-readable name of the active palette, e.g. "Ocean" or "Forest". */
export function paletteLabel(id: ThemePalette = activePalette): string {
  if (id === 'wallpaper') return wallpaper ? 'Wallpaper' : 'Ocean';
  return THEME_PALETTES.find((p) => p.id === id)?.label ?? 'Ocean';
}

/** Applies scheme, palette, and font pairing atomically. */
export function setTheme(next: { scheme?: ColorScheme; palette?: ThemePalette; fontPair?: FontPair }): void {
  const nextScheme = next.scheme ?? scheme;
  const nextPalette = next.palette === 'wallpaper' ? (wallpaper ? 'wallpaper' : 'ocean')
    : next.palette && next.palette in PALETTES ? next.palette : activePalette;
  const nextFont = next.fontPair && next.fontPair in FONT_SPECS ? next.fontPair : activeFontPair;
  if (nextScheme === scheme && nextPalette === activePalette && nextFont === activeFontPair) return;

  scheme = nextScheme;
  activePalette = nextPalette;
  activeFontPair = nextFont;

  applyPalette();
}

function applyPalette() {
  const bundle = activePalette === 'wallpaper' ? wallpaper ?? PALETTES.ocean : PALETTES[activePalette];
  Object.assign(colors, scheme === 'light' ? bundle.light : bundle.dark);
  Object.assign(gradient, scheme === 'light' ? bundle.lightGradient : bundle.darkGradient);
  Object.assign(elevation, scheme === 'light' ? lightElevation : darkElevation);
  version += 1;
}

/** Swaps only light/dark mode while preserving the active palette and font pair. */
export function setColorScheme(next: ColorScheme): void {
  setTheme({ scheme: next });
}

/**
 * `StyleSheet.create` for styles that read the palette or typography. The factory re-runs after
 * any theme switch, so `styles.foo` always hands back colors and fonts from the current theme.
 */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function themedStyles<T extends NamedStyles<T> | NamedStyles<any>>(factory: () => T & NamedStyles<any>): T {
  let built: T | undefined;
  let builtAt = -1;
  const build = (): T => {
    if (builtAt !== version) {
      built = StyleSheet.create(factory());
      builtAt = version;
    }
    return built as T;
  };
  return new Proxy({} as T, {
    get: (_target, key) => build()[key as keyof T],
    has: (_target, key) => key in build(),
    ownKeys: () => Reflect.ownKeys(build()),
    getOwnPropertyDescriptor: (_target, key) => Reflect.getOwnPropertyDescriptor(build(), key),
  });
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Material 3 Expressive corner radii. */
export const radius = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 24,
  xl: 28,
  pill: 999,
} as const;

/** Expressive typography scale (paired with tabular numerals for metrics). */
export const font = {
  caption: 11,
  small: 13,
  body: 15,
  large: 18,
  title: 24,
  display: 32,
  hero: 36,
} as const;

/** Minimum height for anything tappable: usable with sweaty hands, one-handed. */
export const TAP_MIN = 56;
