import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { SETTINGS_KEYS, readSetting, writeSetting } from '../../services/db/settingsRepository';
import { DEFAULT_PALETTE_ID, getPalette } from './palettes';
import { spacing, shape, typescale, type PaletteId, type Theme } from './tokens';

type ThemeContextValue = {
  theme: Theme;
  /** Switches palette immediately and persists the choice. */
  setPalette: (id: PaletteId) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function buildTheme(paletteId: PaletteId): Theme {
  const palette = getPalette(paletteId);
  return {
    paletteId: palette.id,
    colors: palette.colors,
    shape,
    typescale,
    spacing,
  };
}

/**
 * Supplies the active theme and persists the user's palette choice.
 *
 * The stored preference is read once on mount. Until it arrives we render with
 * the default palette rather than blocking — both are dark schemes, so the worst
 * case is a brief accent-colour shift instead of a blank screen.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [paletteId, setPaletteId] = useState<PaletteId>(DEFAULT_PALETTE_ID);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const stored = await readSetting(SETTINGS_KEYS.paletteId);
      // `getPalette` tolerates unknown ids, so a stale stored value is safe.
      if (!cancelled && stored) setPaletteId(getPalette(stored).id);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setPalette = useCallback((id: PaletteId) => {
    // Apply first so the UI responds instantly; persistence can lag.
    setPaletteId(id);
    void writeSetting(SETTINGS_KEYS.paletteId, id);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme: buildTheme(paletteId), setPalette }),
    [paletteId, setPalette],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside a ThemeProvider.');
  return context.theme;
}

export function useSetPalette(): (id: PaletteId) => void {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useSetPalette must be used inside a ThemeProvider.');
  return context.setPalette;
}

/**
 * Builds a component's stylesheet from the active theme, rebuilding only when the
 * theme changes.
 *
 * The factory calls `StyleSheet.create` itself. That's deliberate: doing it here
 * instead would widen every `'center'` to `string` and force `as const` on half
 * the properties.
 *
 * Pass a module-level factory — an inline arrow would be a new reference on every
 * render and defeat the memo:
 *
 * ```ts
 * const createStyles = (t: Theme) =>
 *   StyleSheet.create({ row: { backgroundColor: t.colors.surface } });
 * // inside the component:
 * const styles = useThemedStyles(createStyles);
 * ```
 */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => factory(theme), [factory, theme]);
}
