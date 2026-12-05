export type ThemeKey =
  | 'prison'
  | 'casino'
  | 'military'
  | 'ranch'
  | 'iceland'
  | 'jungle'
  | 'dragon-city'
  | 'seabreeze'
  | 'desert'
  | 'green-land';

export type SeatShape = 'square' | 'circle' | 'rounded';
export type TableShape = 'oval' | 'octagon' | 'diamond' | 'rectangle' | 'round';
export type EnvironmentPattern = 'ice' | 'foliage' | 'water' | 'sand' | 'wood' | 'diamonds';
export type TableMotif = 'spade' | 'diamond' | 'star' | 'wave' | 'leaf' | 'horseshoe';

export interface ThemeTokens {
  readonly label: string;
  readonly environment: string;
  readonly referenceImage: string;
  readonly accent: string;
  readonly accentLight: string;
  readonly accentShadow: string;
  readonly environmentColor: string;
  readonly background: string;
  readonly backgroundDeep: string;
  readonly foreground: string;
  readonly primaryText: string;
  readonly mutedText: string;
  readonly border: string;
  readonly felt: string;
  readonly feltDeep: string;
  readonly rail: string;
  readonly cardBack: string;
  readonly cardBackAccent: string;
  readonly pattern: EnvironmentPattern;
  readonly seatShape: SeatShape;
  readonly tableShape: TableShape;
  readonly motif: TableMotif;
}

export interface ThemeOption {
  readonly key: ThemeKey;
  readonly label: string;
}

/**
 * The canonical visual vocabulary for the mobile UI. Palette values are sampled
 * in docs/design-system.md from the supplied Behance screenshots; layout tokens
 * are responsive estimates authorized by the user.
 */
export const designTokens = {
  colors: {
    menuBackground: '#350002',
    panel: '#641D1C',
    modeRed: '#AE331B',
    modeBlue: '#135C93',
    modeGreen: '#5B9F06',
    gold: '#DDAD3C',
    goldLight: '#FFCB22',
    white: '#FFFFFF',
    ink: '#1A1A1A',
    scrim: '#070201',
    toggleOn: '#62C44E',
    toggleOff: '#562A40',
    cardFace: '#FDFFFF',
    cardRed: '#D6002A',
    cardBlack: '#1A1A1A',
    icyHud: '#014857',
    icyPanel: '#003D4B',
    iceFelt: '#B4CDDD',
    forestHud: '#1B390B',
    forestFelt: '#05311E',
    desertHud: '#893A1A',
    desertFelt: '#E19B5E',
    woodRail: '#D75B20',
    greenFelt: '#266830',
    avatarPalette: ['#DDAD3C', '#AE331B', '#135C93', '#5B9F06', '#014857', '#1B390B', '#893A1A'],
  },
  typography: {
    family: {
      display: 'Nunito_900Black',
      heading: 'Nunito_800ExtraBold',
      body: 'Nunito_600SemiBold',
      card: 'Nunito_800ExtraBold',
    },
    weight: {
      semibold: '600' as const,
      extraBold: '800' as const,
      black: '900' as const,
    },
    size: {
      micro: 9,
      caption: 11,
      small: 12,
      body: 14,
      control: 16,
      section: 20,
      title: 28,
      display: 36,
      hero: 44,
    },
    lineHeight: {
      compact: 14,
      body: 20,
      title: 32,
      display: 40,
    },
    tracking: {
      compact: 1,
      label: 1.5,
      display: 0.5,
    },
    cardSize: {
      cornerRank: 14,
      cornerRankLineHeight: 15,
      cornerSuit: 12,
      cornerSuitLineHeight: 12,
      pipDense: 15,
      pipLoose: 18,
      courtLetter: 25,
      courtLetterLineHeight: 30,
      courtLabel: 9,
      courtLabelLineHeight: 12,
      courtPip: 21,
      courtPipLineHeight: 27,
      courtDecoration: 8,
      jokerSide: 5.5,
      jokerSideLineHeight: 7,
      jokerSuit: 31,
      jokerSuitLineHeight: 38,
      jokerStar: 23,
      jokerStarLineHeight: 29,
      aceSpade: 48,
      aceLarge: 45,
      aceLineHeight: 55,
      selectionBadge: 12,
    },
    cardBackSize: {
      compactMark: 5,
      compactMarkLineHeight: 6,
      corner: 8,
      cornerLineHeight: 10,
      motif: 16,
      motifLineHeight: 20,
      wordmark: 4.5,
      wordmarkTracking: 0.8,
    },
  },
  spacing: {
    none: 0,
    hairline: 2,
    xsmall: 4,
    small: 8,
    medium: 12,
    large: 16,
    xlarge: 24,
    xxlarge: 32,
    xxxlarge: 48,
  },
  radius: {
    small: 8,
    medium: 12,
    card: 14,
    large: 18,
    panel: 24,
    capsule: 999,
  },
  dimensions: {
    touchTarget: 44,
    compactControl: 36,
    control: 48,
    field: 52,
    header: 52,
    avatar: 40,
    seatAvatar: 42,
    cardAspectRatio: 1.42,
    tableAspectRatio: 1.55,
    webPhoneWidth: 430,
    screenGutter: 20,
    panelGutter: 16,
    handGap: 4,
    cardBackWidth: 104,
    compactCardBackWidth: 13,
    compactCardBackHeight: 18,
    pileCardBackWidth: 53,
    pileCardBackHeight: 77,
    flightCardBackWidth: 48,
    flightCardBackHeight: 70,
    cardBackLayout: {
      compactRadius: 2,
      compactBorder: 0.7,
      pileRadius: 7,
      flightRadius: 7,
      flightBorder: 1.4,
      frameInset: 4,
      frameBorder: 0.8,
      frameRadius: 4,
      compactFrameInset: 1,
      compactFrameBorder: 0.45,
      compactFrameRadius: 1,
      cornerTop: 7,
      cornerBottom: 6,
      medallion: 26,
      medallionRadius: 14,
      medallionBorder: 1,
      wordmarkBottom: 17,
    },
  },
  border: {
    hairline: 1,
    standard: 1.5,
    strong: 2,
    raised: 3,
    buttonEdge: 4,
  },
  shadow: {
    color: '#070201',
    panel: {
      shadowColor: '#070201',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.45,
      shadowRadius: 0,
      elevation: 5,
    },
    card: {
      shadowColor: '#070201',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.48,
      shadowRadius: 0,
      elevation: 4,
    },
  },
  gradient: {
    goldButton: ['#FFCB22', '#DDAD3C'] as const,
  },
  opacity: {
    pressed: 0.78,
    disabled: 0.48,
    subdued: 0.64,
    watermark: 0.06,
  },
} as const;

export const themeOptions: readonly ThemeOption[] = [
  { key: 'prison', label: 'Prison' },
  { key: 'casino', label: 'Casino' },
  { key: 'military', label: 'Military' },
  { key: 'ranch', label: 'Horse stables' },
  { key: 'iceland', label: 'Iceland' },
  { key: 'jungle', label: 'Jungle' },
  { key: 'dragon-city', label: 'Dragon City' },
  { key: 'seabreeze', label: 'Seabreeze' },
  { key: 'desert', label: 'Desert' },
  { key: 'green-land', label: 'Green Land' },
];

const colors = designTokens.colors;
const accent = colors.goldLight;
const accentLight = colors.gold;
const accentShadow = colors.scrim;

/**
 * Preserve the four existing selectable keys while adding the six named
 * reference environments. Legacy choices intentionally map to the second
 * visible table variant for the closest environment: prison→ice/wood,
 * casino→green/cream rail, military→green octagon, ranch→desert/wood.
 */
export const themeTokens: Readonly<Record<ThemeKey, ThemeTokens>> = {
  prison: {
    label: 'Prison', environment: 'Iceland · wood rail', referenceImage: 'behance-07-module-1060467285.webp',
    accent, accentLight, accentShadow, environmentColor: colors.icyHud,
    background: colors.icyHud, backgroundDeep: colors.icyPanel, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.iceFelt, border: colors.iceFelt,
    felt: colors.iceFelt, feltDeep: colors.iceFelt, rail: colors.woodRail,
    cardBack: colors.icyHud, cardBackAccent: colors.iceFelt,
    pattern: 'ice', seatShape: 'rounded', tableShape: 'oval', motif: 'spade',
  },
  casino: {
    label: 'Casino', environment: 'Green Land · pale rail', referenceImage: 'behance-22-module-1060467315.webp',
    accent, accentLight, accentShadow, environmentColor: colors.forestHud,
    background: colors.forestHud, backgroundDeep: colors.forestFelt, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.gold, border: colors.gold,
    felt: colors.forestFelt, feltDeep: colors.forestFelt, rail: colors.gold,
    cardBack: colors.forestHud, cardBackAccent: colors.gold,
    pattern: 'foliage', seatShape: 'circle', tableShape: 'round', motif: 'diamond',
  },
  military: {
    label: 'Military', environment: 'Jungle · octagonal table', referenceImage: 'behance-10-module-1060467289.webp',
    accent, accentLight, accentShadow, environmentColor: colors.forestHud,
    background: colors.forestHud, backgroundDeep: colors.forestFelt, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.gold, border: colors.gold,
    felt: colors.forestFelt, feltDeep: colors.forestFelt, rail: colors.woodRail,
    cardBack: colors.forestHud, cardBackAccent: colors.gold,
    pattern: 'foliage', seatShape: 'rounded', tableShape: 'octagon', motif: 'star',
  },
  ranch: {
    label: 'Horse stables', environment: 'Desert · wood/green table', referenceImage: 'behance-19-module-1060467277.webp',
    accent, accentLight, accentShadow, environmentColor: colors.greenFelt,
    background: colors.desertHud, backgroundDeep: colors.scrim, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.gold, border: colors.woodRail,
    felt: colors.greenFelt, feltDeep: colors.forestFelt, rail: colors.woodRail,
    cardBack: colors.greenFelt, cardBackAccent: colors.gold,
    pattern: 'wood', seatShape: 'circle', tableShape: 'rectangle', motif: 'horseshoe',
  },
  iceland: {
    label: 'Iceland', environment: 'Iceland · blue HUD', referenceImage: 'behance-06-module-1060467311.webp',
    accent, accentLight, accentShadow, environmentColor: colors.icyHud,
    background: colors.icyHud, backgroundDeep: colors.icyPanel, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.iceFelt, border: colors.modeBlue,
    felt: colors.iceFelt, feltDeep: colors.iceFelt, rail: colors.modeBlue,
    cardBack: colors.icyHud, cardBackAccent: colors.iceFelt,
    pattern: 'ice', seatShape: 'circle', tableShape: 'oval', motif: 'spade',
  },
  jungle: {
    label: 'Jungle', environment: 'Jungle · forest oval', referenceImage: 'behance-09-module-1060467291.webp',
    accent, accentLight, accentShadow, environmentColor: colors.forestHud,
    background: colors.forestHud, backgroundDeep: colors.forestFelt, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.modeGreen, border: colors.modeGreen,
    felt: colors.forestFelt, feltDeep: colors.forestFelt, rail: colors.modeGreen,
    cardBack: colors.modeGreen, cardBackAccent: colors.gold,
    pattern: 'foliage', seatShape: 'circle', tableShape: 'oval', motif: 'leaf',
  },
  'dragon-city': {
    label: 'Dragon City', environment: 'Dragon City · teal/wood diamond', referenceImage: 'behance-13-module-1060467293.webp',
    accent, accentLight, accentShadow, environmentColor: colors.icyHud,
    background: colors.icyHud, backgroundDeep: colors.icyPanel, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.iceFelt, border: colors.woodRail,
    felt: colors.icyPanel, feltDeep: colors.icyPanel, rail: colors.woodRail,
    cardBack: colors.modeBlue, cardBackAccent: colors.gold,
    pattern: 'diamonds', seatShape: 'rounded', tableShape: 'diamond', motif: 'diamond',
  },
  seabreeze: {
    label: 'Seabreeze', environment: 'Seabreeze · turquoise oval', referenceImage: 'behance-15-module-1060467267.webp',
    accent, accentLight, accentShadow, environmentColor: colors.modeBlue,
    background: colors.icyHud, backgroundDeep: colors.icyPanel, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.iceFelt, border: colors.modeBlue,
    felt: colors.iceFelt, feltDeep: colors.icyPanel, rail: colors.modeBlue,
    cardBack: colors.modeBlue, cardBackAccent: colors.iceFelt,
    pattern: 'water', seatShape: 'circle', tableShape: 'oval', motif: 'wave',
  },
  desert: {
    label: 'Desert', environment: 'Desert · orange table', referenceImage: 'behance-18-module-1060467281.webp',
    accent, accentLight, accentShadow, environmentColor: colors.desertHud,
    background: colors.desertHud, backgroundDeep: colors.scrim, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.desertFelt, border: colors.woodRail,
    felt: colors.desertFelt, feltDeep: colors.desertHud, rail: colors.woodRail,
    cardBack: colors.desertHud, cardBackAccent: colors.desertFelt,
    pattern: 'sand', seatShape: 'circle', tableShape: 'oval', motif: 'star',
  },
  'green-land': {
    label: 'Green Land', environment: 'Green Land · forest oval', referenceImage: 'behance-21-module-1060467279.webp',
    accent, accentLight, accentShadow, environmentColor: colors.forestHud,
    background: colors.forestHud, backgroundDeep: colors.forestFelt, foreground: colors.white,
    primaryText: colors.white, mutedText: colors.modeGreen, border: colors.modeGreen,
    felt: colors.forestFelt, feltDeep: colors.forestFelt, rail: colors.modeGreen,
    cardBack: colors.forestHud, cardBackAccent: colors.modeGreen,
    pattern: 'foliage', seatShape: 'circle', tableShape: 'oval', motif: 'leaf',
  },
};

export function withAlpha(color: string, alpha: string): string {
  return `${color}${alpha}`;
}
