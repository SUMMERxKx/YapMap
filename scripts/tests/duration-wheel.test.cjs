// The live duration wheel: run the real wheel arithmetic, the duration list, DurationPicker and
// WheelPicker, with the scroll view, animation library and haptics stubbed, and check the values
// on offer, settling, ticks, screen reader steps, reduced motion and larger text.
/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { beforeEach, test } = require('node:test');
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

let reduceMotion;
let fontScale;
let platform;
let ticks;
let scrolls; // every scrollTo the wheel asked for
let reactions; // the wheel's animated reactions, run by hand after the offset moves

const mocks = {
  'react-native': {
    View: 'View',
    Text: 'Text',
    Pressable: 'Pressable',
    StyleSheet: { create: (x) => x },
    useColorScheme: () => 'light',
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale }),
    get Platform() {
      return { OS: platform };
    },
  },
  'react-native-reanimated': {
    __esModule: true,
    default: {
      View: 'Animated.View',
      ScrollView: React.forwardRef(function ScrollView(props, ref) {
        React.useImperativeHandle(ref, () => ({ scrollTo: (to) => scrolls.push(to) }));
        return React.createElement('ScrollView', props);
      }),
    },
    useAnimatedRef: () => React.useRef(null),
    useSharedValue: (value) => React.useRef({ value }).current,
    // The look is worked out once per render, from the offset at that moment.
    useAnimatedStyle: (worklet) => worklet(),
    useReducedMotion: () => reduceMotion,
    useAnimatedReaction: (prepare, react) => {
      const entry = React.useRef(null);
      if (!entry.current) {
        entry.current = { prepare, react, previous: null };
        reactions.push(entry.current);
        const value = prepare();
        react(value, null);
        entry.current.previous = value;
      }
      entry.current.prepare = prepare;
      entry.current.react = react;
    },
  },
  'react-native-worklets': { scheduleOnRN: (fn, ...args) => fn(...args) },
  'expo-haptics': { selectionAsync: () => ticks++ },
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

const { wheelIndexAt, wheelRowLook } = load(resolve('@/lib/wheel'));
const { liveMinuteChoices } = load(resolve('@/lib/live-duration'));
const { DurationPicker } = load(resolve('@/components/live/duration-picker'));
const tokens = load(resolve('@/theme/tokens'));
const ROW = tokens.layout.wheelRowHeight;
const TUNING = { tiltDeg: tokens.motion.wheelTiltDeg, shrink: tokens.motion.wheelShrink, fade: tokens.motion.wheelFade };

beforeEach(() => {
  reduceMotion = false;
  fontScale = 1;
  platform = 'ios';
  ticks = 0;
  scrolls = [];
  reactions = [];
});

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Renders a DurationPicker that keeps its own value, like Live preferences does. */
async function openWheel(initial = 30) {
  const changes = [];
  let setValue;
  function Host() {
    const [value, set] = React.useState(initial);
    setValue = set;
    return React.createElement(DurationPicker, {
      value,
      onChange: (next) => {
        changes.push(next);
        set(next);
      },
    });
  }
  let tree;
  await act(async () => {
    tree = create(React.createElement(Host));
  });
  const scrollView = () => tree.root.find((node) => node.type === 'ScrollView');
  const wheel = () => tree.root.find((node) => node.props.accessibilityRole === 'adjustable' && node.type === 'View');
  const offset = () => scrollView().props.scrollViewOffset;
  const ui = {
    tree,
    changes,
    wheel,
    scrollView,
    rows: () => tree.root.findAll((node) => node.type === 'Animated.View'),
    // The scroll view moved: the offset changes on the UI thread and the reactions see it.
    moveTo: async (y) => {
      offset().value = y;
      await act(async () => {
        for (const entry of reactions) {
          const value = entry.prepare();
          if (value !== entry.previous) entry.react(value, entry.previous);
          entry.previous = value;
        }
      });
    },
    fire: (name, ...args) => act(async () => scrollView().props[name](...args)),
    setValue: (value) => act(async () => setValue(value)),
    layout: () => act(async () => scrollView().props.onLayout({ nativeEvent: { layout: { height: 220 } } })),
  };
  await ui.layout();
  return ui;
}

function rowText(row) {
  return row.findAll((node) => node.type === 'Text').map((node) => [].concat(node.props.children).join(''))[0];
}

test('the wheel offers 5 to 60 minutes in 5-minute steps, as the app and server allow', () => {
  assert.deepEqual(liveMinuteChoices(), [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
});

test('the row in the middle is the one nearest the offset, kept inside the list', () => {
  assert.equal(wheelIndexAt(0, ROW, 12), 0);
  assert.equal(wheelIndexAt(ROW * 5, ROW, 12), 5);
  assert.equal(wheelIndexAt(ROW * 5.49, ROW, 12), 5);
  assert.equal(wheelIndexAt(ROW * 5.51, ROW, 12), 6);
  assert.equal(wheelIndexAt(-ROW * 2, ROW, 12), 0);
  assert.equal(wheelIndexAt(ROW * 40, ROW, 12), 11);
  assert.equal(wheelIndexAt(Number.NaN, ROW, 12), 0);
  assert.equal(wheelIndexAt(100, ROW, 0), 0);
});

test('rows tilt away and fade from the middle, and stay flat with reduced motion', () => {
  const middle = wheelRowLook(0, false, TUNING);
  assert.deepEqual(middle, { opacity: 1, rotateXDeg: -0, scale: 1 });

  const above = wheelRowLook(-1, false, TUNING);
  const below = wheelRowLook(1, false, TUNING);
  assert.equal(above.opacity, TUNING.fade[1]);
  assert.equal(above.rotateXDeg, TUNING.tiltDeg);
  assert.equal(below.rotateXDeg, -TUNING.tiltDeg);
  assert.equal(below.scale, 1 - TUNING.shrink);

  // Between rows the look moves smoothly, and far rows never tilt past the last step.
  const halfway = wheelRowLook(0.5, false, TUNING);
  assert.equal(halfway.opacity, (TUNING.fade[0] + TUNING.fade[1]) / 2);
  assert.deepEqual(wheelRowLook(9, false, TUNING), wheelRowLook(3, false, TUNING));

  const flat = wheelRowLook(-2, true, TUNING);
  assert.deepEqual(flat, { opacity: TUNING.fade[2], rotateXDeg: 0, scale: 1 });
});

test('screen readers meet one adjustable Duration control with the minutes spoken', async () => {
  const ui = await openWheel(30);
  const wheel = ui.wheel().props;
  assert.equal(wheel.accessible, true);
  assert.equal(wheel.accessibilityLabel, 'Duration');
  assert.equal(wheel['aria-valuetext'], '30 minutes');
  assert.equal(wheel.accessibilityHint, 'From 5 to 60 minutes, in 5-minute steps.');
  // The rows themselves stay out of the screen reader's way.
  assert.equal(ui.scrollView().props.importantForAccessibility, 'no-hide-descendants');
  assert.equal(ui.scrollView().props.accessibilityElementsHidden, true);

  assert.deepEqual(ui.rows().map(rowText), ['5', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60']);
  const unit = ui.tree.root.findAll((node) => node.type === 'Text').map((node) => [].concat(node.props.children).join(''));
  assert.equal(unit.filter((text) => text === 'min').length, 1, 'one fixed "min" label');
});

test('the wheel opens on the saved length, and a length off the wheel shows as the nearest', async () => {
  let ui = await openWheel(45);
  assert.deepEqual(ui.scrollView().props.contentOffset, { x: 0, y: 8 * ROW });
  assert.deepEqual(scrolls, [{ x: 0, y: 8 * ROW, animated: false }]);
  assert.equal(ticks, 0, 'opening the wheel does not tick');

  ui = await openWheel(120);
  assert.equal(ui.wheel().props['aria-valuetext'], '60 minutes');
  ui = await openWheel(7);
  assert.equal(ui.wheel().props['aria-valuetext'], '5 minutes');
  assert.deepEqual(ui.changes, [], 'showing the nearest length does not change what was saved');
});

test('a flick that glides to a stop chooses the row it lands on, once', async () => {
  const ui = await openWheel(30);
  scrolls = [];
  await ui.fire('onScrollBeginDrag');
  await ui.moveTo(4 * ROW);
  await ui.fire('onScrollEndDrag');
  await ui.fire('onMomentumScrollBegin');
  await ui.moveTo(3.4 * ROW);
  await ui.fire('onMomentumScrollEnd');
  assert.deepEqual(ui.changes, [20]);
  // It lines the row up exactly in the band.
  assert.deepEqual(scrolls, [{ x: 0, y: 3 * ROW, animated: true }]);
  await wait(tokens.motion.wheelSettleMs + 30);
  assert.deepEqual(ui.changes, [20], 'the drag end did not choose a second time');
});

test('a drag that stops without a glide chooses after a short pause', async () => {
  const ui = await openWheel(30);
  await ui.fire('onScrollBeginDrag');
  await ui.moveTo(7 * ROW);
  await ui.fire('onScrollEndDrag');
  assert.deepEqual(ui.changes, []);
  await act(() => wait(tokens.motion.wheelSettleMs + 30));
  assert.deepEqual(ui.changes, [40]);
});

test('on the web, where there are no drag events, the wheel chooses once scrolling stops', async () => {
  platform = 'web';
  const ui = await openWheel(30);
  await ui.moveTo(1.2 * ROW);
  await ui.fire('onScroll', { nativeEvent: { contentOffset: { y: 1.2 * ROW } } });
  await act(() => wait(tokens.motion.wheelSettleMs + 30));
  assert.deepEqual(ui.changes, [10]);
});

test('each row that passes the middle ticks once', async () => {
  const ui = await openWheel(30);
  await ui.fire('onScrollBeginDrag');
  for (const y of [5.2, 5.6, 6.1, 6.6, 7.3, 7.6, 8].map((rows) => rows * ROW)) await ui.moveTo(y);
  assert.equal(ticks, 3); // 35, 40 and 45 reached the middle
});

test('screen reader swipes move one step and stop at each end', async () => {
  const ui = await openWheel(55);
  const swipe = (actionName) => act(async () => ui.wheel().props.onAccessibilityAction({ nativeEvent: { actionName } }));
  scrolls = [];
  await swipe('increment');
  assert.deepEqual(ui.changes, [60]);
  assert.equal(ui.wheel().props['aria-valuetext'], '60 minutes');
  assert.deepEqual(scrolls, [{ x: 0, y: 11 * ROW, animated: true }], 'the wheel turns to match');
  await swipe('increment');
  assert.deepEqual(ui.changes, [60], 'nothing past 60');

  await ui.setValue(5);
  ui.changes.length = 0;
  await swipe('decrement');
  assert.deepEqual(ui.changes, [], 'nothing below 5');
  await swipe('increment');
  assert.deepEqual(ui.changes, [10]);
});

test('tapping a row above or below the middle moves to it', async () => {
  const ui = await openWheel(30);
  scrolls = [];
  const press = (minutes) =>
    act(async () => {
      const rows = ui.tree.root.findAll((node) => node.type === 'Pressable');
      rows.find((row) => rowText(row) === String(minutes)).props.onPress();
    });
  await press(35);
  assert.deepEqual(ui.changes, [35]);
  assert.deepEqual(scrolls, [{ x: 0, y: 6 * ROW, animated: true }]);
  await press(35);
  assert.deepEqual(ui.changes, [35], 'tapping the chosen row changes nothing');
});

test('with reduced motion the rows stay flat and the wheel jumps instead of gliding', async () => {
  reduceMotion = true;
  const ui = await openWheel(30);
  for (const row of ui.rows()) {
    const look = [].concat(row.props.style).find((style) => style && style.transform);
    assert.equal(look.transform.find((part) => part.rotateX).rotateX, '0deg');
    assert.equal(look.transform.find((part) => 'scale' in part).scale, 1);
  }
  scrolls = [];
  await act(async () => ui.wheel().props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
  assert.deepEqual(scrolls, [{ x: 0, y: 6 * ROW, animated: false }]);

  scrolls = [];
  await ui.fire('onScrollBeginDrag');
  await ui.moveTo(2.3 * ROW);
  await ui.fire('onScrollEndDrag');
  await ui.fire('onMomentumScrollEnd');
  assert.deepEqual(scrolls, [{ x: 0, y: 2 * ROW, animated: false }]);
  assert.deepEqual(ui.changes, [35, 15]);
});

test('rows grow with larger text, up to the same cap as the text', async () => {
  fontScale = 1.5;
  let ui = await openWheel(30);
  let style = [].concat(ui.wheel().props.style).find((part) => part && part.height);
  assert.equal(style.height, Math.round(ROW * 1.5) * tokens.layout.wheelVisibleRows);
  assert.equal(ui.scrollView().props.snapToInterval, Math.round(ROW * 1.5));

  fontScale = 3;
  ui = await openWheel(30);
  style = [].concat(ui.wheel().props.style).find((part) => part && part.height);
  assert.equal(ui.scrollView().props.snapToInterval, Math.round(ROW * 1.8));
  assert.equal(style.height, Math.round(ROW * 1.8) * tokens.layout.wheelVisibleRows);

  fontScale = 0.85;
  ui = await openWheel(30);
  assert.equal(ui.scrollView().props.snapToInterval, ROW, 'smaller text keeps rows big enough to touch');
});
