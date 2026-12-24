// Check that the Live Beacon drawn in the app matches the brand file the icons are made from,
// and that every icon and splash image the Expo config names exists at the size it needs.
/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
// Every path below is fixed in this file or comes from the repository's own app.json.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const read = (file) => fs.readFileSync(path.join(root, file));

/** The mark's geometry from an SVG file: its arcs, their stroke width, and the spark. */
function geometry(svg) {
  return {
    arcs: [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((match) => match[1]),
    arcWidth: Number(/stroke-width="([\d.]+)"/.exec(svg)[1]),
    spark: (([, cx, cy, r]) => ({ cx: Number(cx), cy: Number(cy), r: Number(r) }))(
      /<circle[^>]*cx="([\d.]+)"[^>]*cy="([\d.]+)"[^>]*r="([\d.]+)"/.exec(svg),
    ),
  };
}

/** Width and height from a PNG's header. */
function pngSize(file) {
  const png = read(file);
  assert.equal(png.toString('ascii', 1, 4), 'PNG', `${file} is a PNG`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

test('the app draws exactly the mark in assets/brand/yap-mark.svg', () => {
  const { outputText } = ts.transpileModule(read('src/components/brand/yap-logo.tsx').toString(), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  // Only BEACON is read, so one small stand-in serves every import.
  const stub = { StyleSheet: { create: (styles) => styles } };
  vm.runInNewContext(outputText, { module, exports: module.exports, require: () => stub });
  const { grid, arcs, arcWidth, spark } = module.exports.BEACON;

  const brand = read('assets/brand/yap-mark.svg').toString();
  assert.match(brand, new RegExp(`viewBox="0 0 ${grid} ${grid}"`));
  assert.deepEqual(geometry(brand), { arcs: [...arcs], arcWidth, spark: { ...spark } });
  // The iOS icon layer is generated from the same drawing.
  assert.deepEqual(geometry(read('assets/expo.icon/Assets/yap-mark.svg').toString()), geometry(brand));
});

test('every icon and splash image in app.json exists at the size Expo needs', () => {
  const { expo } = JSON.parse(read('app.json'));
  const splash = expo.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen')[1];
  const square = (file, side) => assert.deepEqual(pngSize(file), [side, side], file);
  square(expo.icon, 1024);
  square(expo.android.adaptiveIcon.foregroundImage, 1024);
  square(expo.android.adaptiveIcon.backgroundImage, 1024);
  square(expo.android.adaptiveIcon.monochromeImage, 432);
  square(splash.image, 1024);
  square(splash.dark.image, 1024);
  square(expo.web.favicon, 48);
  square('site/icon.png', 1024);
  assert.deepEqual(read('site/icon.png'), read(expo.icon), 'the support site uses the app icon');
  assert.ok(fs.statSync(path.join(root, expo.ios.icon, 'icon.json')).isFile(), 'the iOS icon bundle exists');
});
