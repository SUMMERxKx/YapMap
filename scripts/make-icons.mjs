// Builds every app icon, splash and favicon from the one mark in assets/brand/yap-mark.svg.
//
//   npm run icons
//
// Each image is described as a small SVG (a background plus the mark at the right size and in
// the right colours) and drawn with resvg, so it needs nothing installed beyond npm packages.
// Colours come from src/theme/tokens.ts. Re-run this after editing the mark and commit the PNGs.

import { Resvg } from '@resvg/resvg-js';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets/images');

const GREEN = '#15803D'; // palette.light.green: icon backgrounds, the arcs on the light splash
const DARK_GREEN = '#22C55E'; // palette.dark.beaconArc: the arcs on the dark splash
const OAT = '#FAF8F5'; // palette.light.background: the arcs on a green icon
const SPARK = '#F2A541'; // palette.light.accent: the spark, in every colour version

// The mark's drawing, read from the brand file: its 100 x 100 grid, the two arcs and the spark.
const source = readFileSync(join(root, 'assets/brand/yap-mark.svg'), 'utf8');
const arcs = [...source.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((match) => match[1]);
const arcWidth = Number(/stroke-width="([\d.]+)"/.exec(source)?.[1]);
const spark = /<circle[^>]*cx="([\d.]+)"[^>]*cy="([\d.]+)"[^>]*r="([\d.]+)"/.exec(source);
if (arcs.length !== 2 || !arcWidth || !spark) throw new Error('assets/brand/yap-mark.svg is not the Live Beacon mark');

/** The mark as SVG markup, drawn `size` pixels square with its top left corner at (x, y). */
function mark({ x, y, size, arc, sparkColor = SPARK }) {
  const paths = arcs
    .map((d) => `<path d="${d}" stroke="${arc}" stroke-width="${arcWidth}" stroke-linecap="round" fill="none"/>`)
    .join('');
  const circle = `<circle cx="${spark[1]}" cy="${spark[2]}" r="${spark[3]}" fill="${sparkColor}"/>`;
  return `<g transform="translate(${x} ${y}) scale(${size / 100})">${paths}${circle}</g>`;
}

/** A square canvas with an optional background shape and the mark centred on it. */
function canvas(px, { background = '', markSize, arc, sparkColor }) {
  const offset = (px - markSize) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}">${background}${
    markSize ? mark({ x: offset, y: offset, size: markSize, arc, sparkColor }) : ''
  }</svg>`;
}

function write(file, svg) {
  const png = new Resvg(svg, { fitTo: { mode: 'original' }, background: 'rgba(0,0,0,0)' }).render().asPng();
  // Every file name comes from the fixed list of images below.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  writeFileSync(join(out, file), png);
}

const fill = (px, colour) => `<rect width="${px}" height="${px}" fill="${colour}"/>`;

// The mark is drawn at 56% of the icon, as on the design board: its visible part then sits
// well inside the 60% safe zone.
const ICON_MARK = 0.56;
// Android launchers show the middle 72 of the adaptive icon's 108 units, so the mark is
// scaled to that visible part, which keeps it inside the 66-unit safe circle.
const ANDROID_VISIBLE = 72 / 108;

// App icon (Expo Go, web and older Android): green square, oat arcs, orange spark.
write('icon.png', canvas(1024, { background: fill(1024, GREEN), markSize: 1024 * ICON_MARK, arc: OAT }));

// Android adaptive icon: the mark on a transparent layer over a plain green one.
write('android-icon-foreground.png', canvas(1024, { markSize: Math.round(1024 * ANDROID_VISIBLE * ICON_MARK), arc: OAT }));
write('android-icon-background.png', canvas(1024, { background: fill(1024, GREEN) }));
// Monochrome (Android 13 themed icons): only the shape matters, the system picks the colour.
write(
  'android-icon-monochrome.png',
  canvas(432, { markSize: Math.round(432 * ANDROID_VISIBLE * ICON_MARK), arc: '#FFFFFF', sparkColor: '#FFFFFF' }),
);

// Notification icon (the Android live notice and Yap's notifications): Android draws only the
// shape, in white or the accent colour, so the whole mark is white on a transparent square.
write('notification-icon.png', canvas(96, { markSize: 84, arc: '#FFFFFF', sparkColor: '#FFFFFF' }));

// Splash: the full-colour mark alone on the splash background of each colour scheme.
write('splash-icon.png', canvas(1024, { markSize: 1024, arc: GREEN }));
write('splash-icon-dark.png', canvas(1024, { markSize: 1024, arc: DARK_GREEN }));

// Favicon: a small rounded green tile, drawn at 8x and scaled down to 48 px by resvg.
const tile = `<rect width="384" height="384" rx="88" fill="${GREEN}"/>`;
const favicon = canvas(384, { background: tile, markSize: 384 * (28 / 48), arc: OAT });
writeFileSync(
  join(out, 'favicon.png'),
  new Resvg(favicon, { fitTo: { mode: 'width', value: 48 }, background: 'rgba(0,0,0,0)' }).render().asPng(),
);

// iOS (Xcode 26 Icon Composer): the .icon bundle draws this SVG over its green fill. Its size
// on the 1024-point canvas sets how large the mark appears, matching the other icons.
mkdirSync(join(root, 'assets/expo.icon/Assets'), { recursive: true });
const iosSize = Math.round(1024 * ICON_MARK);
writeFileSync(
  join(root, 'assets/expo.icon/Assets/yap-mark.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="${iosSize}" height="${iosSize}" viewBox="0 0 100 100" fill="none">${mark({
    x: 0,
    y: 0,
    size: 100,
    arc: OAT,
  })}</svg>\n`,
);

// The support site shows the app icon in its header and as its favicon.
copyFileSync(join(out, 'icon.png'), join(root, 'site/icon.png'));

console.log('Icons written to assets/images, assets/expo.icon and site/icon.png');
