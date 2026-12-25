// The live duration slider: run the real step and range logic and the shared DurationPicker,
// with the native slider stubbed, and check the values on offer, the live readout, the ends of
// the range, screen reader steps and the touch target.
/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '../..');

// All file paths come from the app's own imports below.
function transpile(file) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
}

const mocks = {
  'react-native': {
    View: 'View',
    Text: 'Text',
    StyleSheet: { create: (x) => x },
    useColorScheme: () => 'light',
  },
  '@react-native-community/slider': { __esModule: true, default: 'Slider' },
};

const cache = new Map();
function resolve(id) {
  const base = path.join(root, 'src', id.slice(2));
  for (const candidate of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.ts')]) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve ${id}`);
}
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const localRequire = (id) => {
    if (mocks[id]) return mocks[id];
    if (id.startsWith('@/')) return load(resolve(id));
    if (id.startsWith('./')) return load(resolve(`@/${path.relative(path.join(root, 'src'), path.join(path.dirname(file), id))}`));
    // eslint-disable-next-line security/detect-non-literal-require
    return require(id);
  };
  vm.runInThisContext(`(function(require,module,exports){${transpile(file)}\n})`, { filename: file })(
    localRequire,
    module,
    module.exports,
  );
  return module.exports;
}

const { LIVE_MINUTES } = load(resolve('@/data/constants'));
const { clampLiveMinutes } = load(resolve('@/lib/live-duration'));
const { DurationPicker } = load(resolve('@/components/live/duration-picker'));
const tokens = load(resolve('@/theme/tokens'));

/** Renders the slider holding its own value, like Live preferences and profile setup do. */
async function openSlider(initial = 30) {
  const changes = [];
  function Host() {
    const [value, setValue] = React.useState(initial);
    return React.createElement(DurationPicker, {
      value,
      onChange: (next) => {
        changes.push(next);
        setValue(next);
      },
    });
  }
  let tree;
  await act(async () => {
    tree = create(React.createElement(Host));
  });
  const control = () => tree.root.find((node) => node.type === 'View' && node.props.accessibilityRole === 'adjustable');
  const slider = () => tree.root.find((node) => node.type === 'Slider');
  const texts = () => tree.root.findAll((node) => node.type === 'Text').map((node) => [].concat(node.props.children).join(''));
  return {
    changes,
    control,
    slider,
    texts,
    readout: () => texts()[1],
    drag: (value) => act(async () => slider().props.onValueChange(value)),
    swipe: (actionName) => act(async () => control().props.onAccessibilityAction({ nativeEvent: { actionName } })),
  };
}

test('durations run from 5 to 60 minutes in 5-minute steps, as the app offered before', () => {
  assert.deepEqual(LIVE_MINUTES, { min: 5, max: 60, step: 5, default: 30 });
  for (let minutes = 5; minutes <= 60; minutes += 5) assert.equal(clampLiveMinutes(minutes), minutes);
});

test('any value snaps to the nearest step and stays inside the range', () => {
  assert.equal(clampLiveMinutes(32), 30);
  assert.equal(clampLiveMinutes(33), 35);
  assert.equal(clampLiveMinutes(37.4), 35);
  assert.equal(clampLiveMinutes(0), 5);
  assert.equal(clampLiveMinutes(-10), 5);
  assert.equal(clampLiveMinutes(61), 60);
  assert.equal(clampLiveMinutes(120), 60);
  assert.equal(clampLiveMinutes(Number.NaN), LIVE_MINUTES.default);
});

test('the slider offers exactly the steps, filled in green, with the ends of the range under it', async () => {
  const ui = await openSlider(30);
  const slider = ui.slider().props;
  assert.equal(slider.minimumValue, 5);
  assert.equal(slider.maximumValue, 60);
  assert.equal(slider.step, 5);
  assert.equal(slider.value, 30);
  assert.equal(slider.minimumTrackTintColor, tokens.palette.light.green);
  assert.equal(slider.thumbTintColor, tokens.palette.light.green);
  assert.equal(slider.maximumTrackTintColor, tokens.palette.light.inputBorder);
  // Big enough to touch.
  assert.ok(slider.style.height >= 44, `slider height ${slider.style.height}`);
  assert.deepEqual(ui.texts(), ['Duration', '30 min', '5 min', '60 min']);
});

test('the chosen time updates as the thumb moves, one change per step', async () => {
  const ui = await openSlider(30);
  await ui.drag(35);
  assert.equal(ui.readout(), '35 min');
  await ui.drag(35); // the same step again changes nothing
  await ui.drag(60);
  assert.equal(ui.readout(), '60 min');
  await ui.drag(5);
  assert.equal(ui.readout(), '5 min');
  assert.deepEqual(ui.changes, [35, 60, 5]);
});

test('a value between steps, as a web slider can send, snaps to the nearest step', async () => {
  const ui = await openSlider(30);
  await ui.drag(41.7);
  assert.deepEqual(ui.changes, [40]);
  assert.equal(ui.slider().props.value, 40);
});

test('a saved length off the steps shows as the nearest one without changing it', async () => {
  let ui = await openSlider(120);
  assert.equal(ui.slider().props.value, 60);
  assert.equal(ui.readout(), '60 min');
  ui = await openSlider(32);
  assert.equal(ui.readout(), '30 min');
  assert.deepEqual(ui.changes, []);
});

test('screen readers meet one adjustable control that moves 5 minutes a swipe and stops at the ends', async () => {
  const ui = await openSlider(55);
  const control = ui.control().props;
  assert.equal(control.accessible, true);
  assert.equal(control.accessibilityLabel, 'Duration');
  assert.equal(control['aria-valuetext'], '55 minutes');
  assert.equal(control.accessibilityHint, 'From 5 to 60 minutes, in 5-minute steps.');
  // The slider itself is hidden, since phones would step it by a share of the range.
  assert.equal(ui.slider().props['aria-hidden'], true);

  await ui.swipe('increment');
  assert.equal(ui.control().props['aria-valuetext'], '60 minutes');
  await ui.swipe('increment');
  assert.deepEqual(ui.changes, [60], 'nothing past 60');

  for (let i = 0; i < 12; i++) await ui.swipe('decrement');
  assert.equal(ui.control().props['aria-valuetext'], '5 minutes');
  assert.equal(ui.changes.at(-1), 5);
  assert.equal(ui.changes.length, 12, 'eleven steps down from 60, then nothing below 5');
});
