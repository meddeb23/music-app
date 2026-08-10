import { PixelRatio } from 'react-native';

/**
 * Material 3 design tokens.
 *
 * Follows M3's role-based colour model rather than naming colours after what
 * they look like: components ask for `primary` or `surfaceContainerHigh`, and
 * swapping the palette re-skins the whole app without touching a component.
 *
 * Dark-only for now — every palette is a dark scheme. Light schemes are R6, and
 * the `ColorScheme` shape is what they'll fill in.
 *
 * @see https://m3.material.io/styles/color/roles
 */

/** M3 colour roles, limited to the ones this app actually uses. */
export type ColorScheme = {
  /** Primary accent — the palette's identity. Used for active states and CTAs. */
  primary: string;
  /** Content drawn on top of `primary`. */
  onPrimary: string;
  /** Filled accent container, quieter than `primary`. */
  primaryContainer: string;
  /** Content on top of `primaryContainer`. */
  onPrimaryContainer: string;

  /** Supporting accent, for secondary emphasis. */
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;

  /** Destructive and failure states. */
  error: string;
  onError: string;

  /**
   * Tonal surface ramp. M3 signals elevation by shifting surface tone rather
   * than stacking shadows, which reads far better on dark backgrounds.
   * Lowest → Highest is furthest → nearest the viewer.
   */
  surfaceContainerLowest: string;
  surface: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;

  /** Primary text/icon colour on any surface. */
  onSurface: string;
  /** Secondary text — labels, captions, metadata. */
  onSurfaceVariant: string;
  /** Lowest-emphasis text — disabled states, hints. */
  onSurfaceFaint: string;

  /** Borders and dividers with real separating work to do. */
  outline: string;
  /** Decorative hairlines. */
  outlineVariant: string;

  /** Full-screen dim behind modals and sheets. */
  scrim: string;
};

/**
 * M3 shape scale. Larger radii than Material 2 throughout — this is most of what
 * makes an M3 layout read as current rather than dated.
 */
export const shape = {
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 28,
  /** Fully rounded, for pills and circular buttons. */
  full: 999,
} as const;

/**
 * M3 type scale, trimmed to the styles in use. `fontWeight` is typed as the
 * literal union React Native expects.
 */
export const typescale = {
  displaySmall: { fontSize: 36, lineHeight: 44, fontWeight: '700' },
  headlineMedium: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  headlineSmall: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  titleLarge: { fontSize: 20, lineHeight: 28, fontWeight: '600' },
  titleMedium: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  titleSmall: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  bodyLarge: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  labelMedium: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  labelSmall: { fontSize: 11, lineHeight: 16, fontWeight: '500' },
} as const;

/** 4pt spacing scale. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * The OS font scale, clamped.
 *
 * Row heights are multiplied by this so that a user with large system text gets
 * taller rows rather than clipped ones. That matters specifically because the
 * songs list uses `getItemLayout` for scroll performance, which requires the row
 * height to be known up front — so it can't simply be left to grow naturally.
 *
 * Clamped at 1.6 because beyond that a two-line row becomes so tall that only two
 * or three fit on screen; the accompanying `maxFontSizeMultiplier` on those labels
 * keeps the text inside the height reserved here.
 *
 * Read once at module load. Changing the system font size restarts the activity,
 * so there's no live-update case to handle.
 */
export const FONT_SCALE = Math.min(Math.max(PixelRatio.getFontScale(), 1), 1.6);

/** Cap applied to scalable text, matching the row-height clamp above. */
export const MAX_FONT_MULTIPLIER = 1.6;

/** Height of the mini player, so lists can pad their content past it. */
export const MINI_PLAYER_HEIGHT = Math.round(68 * FONT_SCALE);

/**
 * Height of the tab bar excluding the safe-area inset. Shared so the globally
 * positioned mini player can sit exactly on top of it.
 */
export const TAB_BAR_HEIGHT = Math.round(64 * FONT_SCALE);

/** Songs-list row height — fixed per launch, so FlatList can use getItemLayout. */
export const ROW_HEIGHT = Math.round(64 * FONT_SCALE);

/** A palette the user can pick in settings. */
export type Palette = {
  id: PaletteId;
  /** Shown in the settings list. */
  name: string;
  /** One-line character description. */
  description: string;
  colors: ColorScheme;
};

export type PaletteId = 'violet' | 'cyan' | 'magenta' | 'ember' | 'minimal';

/** The resolved theme handed to components. */
export type Theme = {
  paletteId: PaletteId;
  colors: ColorScheme;
  shape: typeof shape;
  typescale: typeof typescale;
  spacing: typeof spacing;
};
