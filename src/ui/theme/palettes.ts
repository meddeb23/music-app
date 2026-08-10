import type { Palette, PaletteId } from './tokens';

/**
 * The five selectable dark schemes.
 *
 * Each follows M3's dark-theme conventions: a light, desaturated `primary` (dark
 * themes put the *light* tone on the accent so it stays legible), a darker
 * `primaryContainer` for filled surfaces, and a five-step surface ramp tinted
 * slightly toward the accent hue. That tint is what stops a dark UI looking like
 * flat grey boxes.
 *
 * `minimal` is the deliberate exception — neutral surfaces, no hue at all.
 */

const violet: Palette = {
  id: 'violet',
  name: 'Nebula',
  description: 'Deep violet and indigo',
  colors: {
    primary: '#B7A6FF',
    onPrimary: '#26126B',
    primaryContainer: '#4B3BAE',
    onPrimaryContainer: '#E7DEFF',

    secondary: '#C9C2E8',
    onSecondary: '#312C45',
    secondaryContainer: '#3F3A56',
    onSecondaryContainer: '#E6DFFF',

    error: '#FFB4AB',
    onError: '#690005',

    surfaceContainerLowest: '#08070F',
    surface: '#12111C',
    surfaceContainer: '#1B1928',
    surfaceContainerHigh: '#242236',
    surfaceContainerHighest: '#2E2B44',

    onSurface: '#E7E4F2',
    onSurfaceVariant: '#A9A4C0',
    onSurfaceFaint: '#6F6A85',

    outline: '#4A4661',
    outlineVariant: '#2C2A3D',

    scrim: 'rgba(0, 0, 0, 0.66)',
  },
};

const cyan: Palette = {
  id: 'cyan',
  name: 'Cryo',
  description: 'Electric cyan on near-black',
  colors: {
    primary: '#6FE3F5',
    onPrimary: '#00363F',
    primaryContainer: '#00505E',
    onPrimaryContainer: '#B4EEFF',

    secondary: '#B0CBD3',
    onSecondary: '#1B343A',
    secondaryContainer: '#324A51',
    onSecondaryContainer: '#CCE7EF',

    error: '#FFB4AB',
    onError: '#690005',

    surfaceContainerLowest: '#040C0F',
    surface: '#0C161A',
    surfaceContainer: '#132025',
    surfaceContainerHigh: '#1B2C32',
    surfaceContainerHighest: '#23383F',

    onSurface: '#DEEEF2',
    onSurfaceVariant: '#9CB4BB',
    onSurfaceFaint: '#647A80',

    outline: '#42585F',
    outlineVariant: '#24343A',

    scrim: 'rgba(0, 0, 0, 0.66)',
  },
};

const magenta: Palette = {
  id: 'magenta',
  name: 'Synth',
  description: 'Hot magenta and pink',
  colors: {
    primary: '#FF9CD2',
    onPrimary: '#5A0A3C',
    primaryContainer: '#7E1B58',
    onPrimaryContainer: '#FFD8EB',

    secondary: '#DFBDD0',
    onSecondary: '#402A37',
    secondaryContainer: '#58404E',
    onSecondaryContainer: '#FDD9EC',

    error: '#FFB4AB',
    onError: '#690005',

    surfaceContainerLowest: '#0F060C',
    surface: '#191016',
    surfaceContainer: '#231720',
    surfaceContainerHigh: '#2E202A',
    surfaceContainerHighest: '#3A2935',

    onSurface: '#F2E3EC',
    onSurfaceVariant: '#C0A5B4',
    onSurfaceFaint: '#836B78',

    outline: '#5D4654',
    outlineVariant: '#382936',

    scrim: 'rgba(0, 0, 0, 0.66)',
  },
};

const ember: Palette = {
  id: 'ember',
  name: 'Ember',
  description: 'Molten red and orange',
  colors: {
    primary: '#FFB4A4',
    onPrimary: '#5F1608',
    primaryContainer: '#8C2E1B',
    onPrimaryContainer: '#FFDBD2',

    secondary: '#E7BDB2',
    onSecondary: '#442A22',
    secondaryContainer: '#5D4037',
    onSecondaryContainer: '#FFDBD1',

    error: '#FF8A80',
    onError: '#5F0000',

    surfaceContainerLowest: '#0F0705',
    surface: '#1A100D',
    surfaceContainer: '#241713',
    surfaceContainerHigh: '#30201A',
    surfaceContainerHighest: '#3C2922',

    onSurface: '#F5E1DB',
    onSurfaceVariant: '#C4A69D',
    onSurfaceFaint: '#8A6E66',

    outline: '#63483F',
    outlineVariant: '#3B2A24',

    scrim: 'rgba(0, 0, 0, 0.66)',
  },
};

const minimal: Palette = {
  id: 'minimal',
  name: 'Mono',
  description: 'Monochrome, no colour at all',
  colors: {
    primary: '#EAEAEE',
    onPrimary: '#1B1B1F',
    primaryContainer: '#3A3A40',
    onPrimaryContainer: '#F4F4F7',

    secondary: '#C6C6CB',
    onSecondary: '#2E2E33',
    secondaryContainer: '#43434A',
    onSecondaryContainer: '#E9E9EE',

    error: '#FFB4AB',
    onError: '#690005',

    surfaceContainerLowest: '#050506',
    surface: '#0E0E10',
    surfaceContainer: '#161618',
    surfaceContainerHigh: '#1F1F22',
    surfaceContainerHighest: '#2A2A2E',

    onSurface: '#E9E9EC',
    onSurfaceVariant: '#ADADB4',
    onSurfaceFaint: '#71717A',

    outline: '#4B4B52',
    outlineVariant: '#2B2B30',

    scrim: 'rgba(0, 0, 0, 0.72)',
  },
};

/** Display order in settings. */
export const PALETTES: Palette[] = [violet, cyan, magenta, ember, minimal];

export const DEFAULT_PALETTE_ID: PaletteId = 'violet';

const BY_ID = new Map<PaletteId, Palette>(PALETTES.map((palette) => [palette.id, palette]));

/**
 * Looks up a palette, falling back to the default. Tolerates an unknown id so a
 * stored preference from a build that had different palettes can't break startup.
 */
export function getPalette(id: string | null | undefined): Palette {
  return BY_ID.get(id as PaletteId) ?? BY_ID.get(DEFAULT_PALETTE_ID)!;
}
