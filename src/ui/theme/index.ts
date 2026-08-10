/**
 * Public entry point for theming.
 *
 * Components import from `src/ui/theme` and never reach into the individual
 * modules, so the internal split (tokens / palettes / provider) can change
 * without touching call sites.
 */
export {
  ThemeProvider,
  useSetPalette,
  useTheme,
  useThemedStyles,
} from './ThemeProvider';

export { DEFAULT_PALETTE_ID, PALETTES, getPalette } from './palettes';

export {
  FONT_SCALE,
  MAX_FONT_MULTIPLIER,
  MINI_PLAYER_HEIGHT,
  ROW_HEIGHT,
  TAB_BAR_HEIGHT,
  shape,
  spacing,
  typescale,
  type ColorScheme,
  type Palette,
  type PaletteId,
  type Theme,
} from './tokens';
