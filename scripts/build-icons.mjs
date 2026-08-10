// Generates every app icon from one parameterised SVG mark, then renders the PNGs
// that app.json points at.
//
//   node scripts/build-icons.mjs
//
// SVG sources are written to assets/icon-source/ and committed, so the icon can be
// edited later rather than being an unmaintainable binary.
//
// Requires `rsvg-convert` (brew install librsvg).

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ASSETS = resolve(process.cwd(), 'assets');
const SOURCE = resolve(ASSETS, 'icon-source');
mkdirSync(SOURCE, { recursive: true });

// Palette lifted from the app's Nebula (default) theme, so the icon and the UI
// share an identity. The violet-to-cyan sweep also nods at the Cryo palette.
const COLORS = {
  backdropOuter: '#08070F',
  backdropInner: '#1B1733',
  accentFrom: '#C9B8FF',
  accentTo: '#6FE3F5',
  glow: '#7B5CF0',
};

/** The canvas every mark is authored against. */
const CANVAS = 1024;
const CENTRE = CANVAS / 2;

const RING_RADIUS = 290;
const RING_WIDTH = 78;
/** Outer diameter of the mark in canvas units, before scaling. */
const MARK_DIAMETER = (RING_RADIUS + RING_WIDTH / 2) * 2;

/**
 * Converts "how much of the canvas the mark should cover" into a scale factor.
 *
 * Sizing by coverage rather than by a hand-picked scale is deliberate: the mark's
 * natural size is only ~0.64 of the canvas, so raw scale values are badly
 * unintuitive — a "0.78" reads as *almost full* but actually covers half the icon.
 */
function scaleForCoverage(coverage) {
  return (coverage * CANVAS) / MARK_DIAMETER;
}

/**
 * The mark: an open progress ring with a play triangle aimed into its gap.
 *
 * Chosen over the obvious equalizer bars or a musical note because the open ring
 * reads specifically as a *player* — progress around a control — and stays
 * legible down to 48px, where thin bars turn to mush. The gap sits at three
 * o'clock so the triangle points through it, which makes the opening look
 * intentional rather than like a letter C.
 *
 * `parts` selects which half to draw. The splash animation needs the ring and the
 * triangle as separate images so the ring can rotate independently — rotating the
 * whole logo would spin the play triangle, which looks broken. Both are rendered
 * on the same canvas at identical geometry, so stacking them reproduces the mark
 * exactly, which is what lets the static native splash hand off without a jump.
 */
function mark({ coverage = 0.74, fill = 'url(#accent)', parts = 'both' } = {}) {
  const scale = scaleForCoverage(coverage);
  const circumference = 2 * Math.PI * RING_RADIUS;

  // Just over a quarter open, so it reads as progress rather than a closed O.
  const gapFraction = 0.28;
  const drawn = circumference * (1 - gapFraction);
  const gap = circumference - drawn;

  /*
   * Rotate so the gap is centred on three o'clock, in line with the apex.
   *
   * With `rotate(R)` the dash begins at `R + 90` degrees clockwise from twelve.
   * The gap ends where the dash begins, so its centre sits half a gap earlier:
   * `R + 90 - gapDegrees / 2`. Setting that to 90 gives `R = gapDegrees / 2`.
   */
  const gapDegrees = gapFraction * 360;
  const rotation = gapDegrees / 2;

  /*
   * Triangle sized so its apex reaches toward the gap without touching the ring.
   * The apex sits further from centre than the base so the shape's centre of
   * *mass* — a third of the way from base to apex — lands on the canvas centre,
   * rather than its bounding box, which would look shifted left.
   */
  const triangle = 'M 412 362 L 412 662 L 700 512 Z';

  const ring = `
    <circle
      cx="${CENTRE}" cy="${CENTRE}" r="${RING_RADIUS}"
      fill="none"
      stroke="${fill}"
      stroke-width="${RING_WIDTH}"
      stroke-linecap="round"
      stroke-dasharray="${drawn.toFixed(2)} ${gap.toFixed(2)}"
      transform="rotate(${rotation.toFixed(2)} ${CENTRE} ${CENTRE})"
    />`;

  const arrow = `
    <path
      d="${triangle}"
      fill="${fill}"
      stroke="${fill}"
      stroke-width="34"
      stroke-linejoin="round"
    />`;

  const body = parts === 'ring' ? ring : parts === 'triangle' ? arrow : ring + arrow;

  return `
  <g transform="translate(${CENTRE} ${CENTRE}) scale(${scale}) translate(${-CENTRE} ${-CENTRE})">${body}
  </g>`;
}

/** Gradient and glow definitions shared by the coloured variants. */
function defs() {
  return `
  <defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${COLORS.accentFrom}" />
      <stop offset="100%" stop-color="${COLORS.accentTo}" />
    </linearGradient>
    <radialGradient id="backdrop" cx="0.5" cy="0.42" r="0.75">
      <stop offset="0%" stop-color="${COLORS.backdropInner}" />
      <stop offset="100%" stop-color="${COLORS.backdropOuter}" />
    </radialGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="${COLORS.glow}" stop-opacity="0.55" />
      <stop offset="60%" stop-color="${COLORS.glow}" stop-opacity="0.12" />
      <stop offset="100%" stop-color="${COLORS.glow}" stop-opacity="0" />
    </radialGradient>
  </defs>`;
}

function svg(body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" width="${CANVAS}" height="${CANVAS}">
${body}
</svg>
`;
}

/** Dark backdrop plus the accent glow behind the mark. */
function backdrop() {
  return `
  <rect width="${CANVAS}" height="${CANVAS}" fill="url(#backdrop)" />
  <circle cx="${CENTRE}" cy="${CENTRE}" r="${CANVAS * 0.46}" fill="url(#glow)" />`;
}

/*
 * Android adaptive icons draw a 108dp canvas but only guarantee the central 72dp
 * is visible — the launcher masks the rest and may animate within it. That safe
 * zone is 72/108 = 0.667 of the canvas, so the mark is held to 0.58 coverage:
 * comfortably inside, without hugging the boundary where a circular mask or a
 * launcher's parallax would clip it.
 */
const ADAPTIVE_COVERAGE = 0.58;

/** Shared by splash-icon and the split animation layers, so they align exactly. */
const SPLASH_COVERAGE = 0.55;

const VARIANTS = [
  {
    name: 'icon',
    size: 1024,
    // Full-bleed: iOS and legacy Android launchers apply their own mask.
    svg: svg(`${defs()}${backdrop()}${mark({ coverage: 0.74 })}`),
  },
  {
    name: 'android-icon-background',
    size: 512,
    // Background layer only — the launcher composites the foreground over it.
    svg: svg(`${defs()}${backdrop()}`),
  },
  {
    name: 'android-icon-foreground',
    size: 512,
    // Transparent, and inside the adaptive safe zone.
    svg: svg(`${defs()}${mark({ coverage: ADAPTIVE_COVERAGE })}`),
  },
  {
    name: 'android-icon-monochrome',
    size: 432,
    /*
     * Themed icons (Android 13+) recolour a monochrome layer to match the user's
     * wallpaper, so this must be flat white on transparent — a gradient here
     * would be tinted into mud.
     */
    svg: svg(mark({ coverage: ADAPTIVE_COVERAGE, fill: '#FFFFFF' })),
  },
  {
    name: 'splash-icon',
    size: 1024,
    // Transparent so it sits on the configured splash background colour.
    svg: svg(`${defs()}${mark({ coverage: SPLASH_COVERAGE })}`),
  },
  {
    name: 'favicon',
    size: 48,
    // Heavier mark: at 48px the thin ring would otherwise disappear.
    svg: svg(`${defs()}${backdrop()}${mark({ coverage: 0.82 })}`),
  },
  /*
   * Split layers for the animated splash. Same coverage as `splash-icon`, so the
   * two stacked reproduce it exactly — which is what lets the static native splash
   * hand off to the animation without a visible jump.
   */
  {
    name: 'splash-ring',
    size: 1024,
    svg: svg(`${defs()}${mark({ coverage: SPLASH_COVERAGE, parts: 'ring' })}`),
  },
  {
    name: 'splash-triangle',
    size: 1024,
    svg: svg(`${defs()}${mark({ coverage: SPLASH_COVERAGE, parts: 'triangle' })}`),
  },
];

for (const variant of VARIANTS) {
  const svgPath = resolve(SOURCE, `${variant.name}.svg`);
  const pngPath = resolve(ASSETS, `${variant.name}.png`);

  writeFileSync(svgPath, variant.svg);
  execFileSync('rsvg-convert', [
    svgPath,
    '--width', String(variant.size),
    '--height', String(variant.size),
    '--output', pngPath,
  ]);

  console.log(`${variant.name}.png  ${variant.size}x${variant.size}`);
}

console.log(`\nSVG sources in assets/icon-source/ — edit those and re-run.`);
