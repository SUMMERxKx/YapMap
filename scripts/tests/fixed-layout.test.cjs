// Render the real text field, chip and Go live screen with platform services stubbed, and check
// that typing, picking and going live never resize or move anything.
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

// All file paths come from the fixed test cases below.
function transpile(file, options = {}) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, ...options },
  }).outputText;
}

const tokens = (() => {
  const module = { exports: {} };
  vm.runInNewContext(transpile('src/theme/tokens.ts'), { module, exports: module.exports });
  return module.exports;
})();

let storeState;
let location;

const mocks = {
  'react-native': {
    ...Object.fromEntries(['View', 'Text', 'TextInput', 'Pressable', 'ScrollView', 'ActivityIndicator'].map((n) => [n, n])),
    StyleSheet: { create: (x) => x, absoluteFill: {} },
    Alert: { alert() {} },
    Linking: { openSettings() {} },
  },
  'react-native-reanimated': {
    __esModule: true,
    default: { View: 'Animated.View', createAnimatedComponent: () => 'AnimatedPressable' },
    Easing: { out: () => null, quad: null },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (value) => ({ value }),
    withRepeat: () => 0,
    withTiming: () => 0,
    interpolateColor: () => null,
  },
  'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
  'expo-haptics': { selectionAsync() {}, impactAsync() {}, ImpactFeedbackStyle: { Heavy: 'heavy', Light: 'light' } },
  'expo-router': { router: { push() {} } },
  '@expo/vector-icons/Ionicons': 'Ionicons',
  '@/theme': { useTheme: () => ({ ...tokens, colors: tokens.palette.light, scheme: 'light' }) },
  '@/components/ui/app-text': { AppText: 'AppText' },
  '@/components/ui/button': { Button: 'Button' },
  '@/components/ui/info-note': { InfoNote: 'InfoNote' },
  '@/components/ui/glass-backdrop': { GlassBackdrop: 'GlassBackdrop' },
  '@/components/ui/form-section': { FieldLabel: 'FieldLabel' },
  '@/components/ui/screen': { KeyboardFieldContext: React.createContext(null) },
  '@/components/chat/active-chat-bar': { ActiveChatBar: 'ActiveChatBar' },
  '@/components/live/hero-button': { HeroButton: 'HeroButton' },
  '@/hooks/use-foreground-location': { useForegroundLocation: () => location },
  '@/hooks/use-countdown': { useCountdown: () => 30 * 60_000 },
  '@/lib/format-time': { formatMinutesLeft: () => '30 min left' },
  '@/lib/error-message': { errorMessage: (_, fallback) => fallback },
  '@/state/store': {
    useStore: (select) => select(storeState),
    dismissExpired() {},
    goGreen: async () => {},
    goOffline: async () => {},
  },
};

function load(file) {
  const module = { exports: {} };
  const localRequire = (id) => {
    if (mocks[id]) return mocks[id];
    if (id === '@/components/ui/press-feedback') return load('src/components/ui/press-feedback.ts');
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

async function render(element) {
  let tree;
  await act(async () => {
    tree = create(element);
  });
  return tree;
}

const flatten = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style ?? {});

test('a multiline field keeps one fixed height and text position from empty to full to focused', async () => {
  const { TextField } = load('src/components/ui/text-field.tsx');
  const shapes = [];
  for (const value of ['', 'Short intro.', 'A very long intro that runs well past four lines. '.repeat(6).slice(0, 300)]) {
    const tree = await render(React.createElement(TextField, { label: 'Intro', value, multiline: true, maxLength: 300, showCounter: true }));
    const shape = () => {
      const style = flatten(tree.root.findByType('TextInput').props.style);
      assert.equal(style.minHeight, undefined, 'never grows with its text');
      assert.equal(style.maxHeight, undefined);
      assert.equal(tree.root.findByType('TextInput').props.scrollEnabled, undefined, 'scrolls inside the box');
      return {
        height: style.height,
        textTop: style.paddingVertical + style.borderWidth,
        textLeft: style.paddingLeft + style.borderWidth,
      };
    };
    const resting = shape();
    await act(async () => tree.root.findByType('TextInput').props.onFocus({}));
    assert.deepEqual(shape(), resting, 'focus border does not move the text');
    shapes.push(resting);
    await act(async () => tree.unmount());
  }
  assert.ok(shapes[0].height > tokens.layout.controlHeight, 'taller than a single-line field');
  for (const shape of shapes) assert.deepEqual(shape, shapes[0], 'same box at every length');
});

test('picking or unpicking a chip never changes its width', async () => {
  const { Chip } = load('src/components/ui/chip.tsx');
  const widths = [];
  for (const selected of [false, true]) {
    const tree = await render(React.createElement(Chip, { label: 'Coffee', selected, onPress() {} }));
    const chip = tree.root.findByType('AnimatedPressable');
    const style = flatten(chip.props.style);
    const tick = chip.findAll((x) => x.type === 'View' && x.props.style?.width !== undefined);
    const tickWidth = tick.length ? tick[0].props.style.width + style.gap : 0;
    assert.equal(tick.length, selected ? 1 : 0);
    assert.equal(chip.findByType('AppText').props.style.fontWeight, '600', 'same weight picked or not');
    widths.push({ outside: style.paddingLeft + style.paddingRight + tickWidth, border: style.borderWidth });
    await act(async () => tree.unmount());
  }
  assert.deepEqual(widths[1], widths[0]);
});

test('the YAP button sits at the centre between two equal halves in every Go live state', async () => {
  const GoLive = load('src/app/(app)/(tabs)/index.tsx').default;
  const states = [
    { availability: null, availabilityExpired: false, offlinePending: false, denied: false },
    { availability: null, availabilityExpired: true, offlinePending: true, denied: true },
    { availability: { expiresAt: 'later', note: 'Here till 4' }, availabilityExpired: false, offlinePending: false, denied: false },
  ];
  for (const { denied, ...state } of states) {
    storeState = { ...state, livePreferences: { minutes: 60, note: '' } };
    location = { denied, request: async () => ({ ok: false }) };
    const tree = await render(React.createElement(GoLive));
    const hero = tree.root.findByType('HeroButton');
    assert.equal(hero.props.live, state.availability !== null);
    const stage = hero.parent.parent;
    const parts = stage.children;
    assert.equal(parts.length, 3, 'only the two halves and the button');
    assert.equal(parts[1], hero.parent);
    for (const half of [parts[0], parts[2]]) {
      assert.equal(flatten(half.props.style).flex, 1, 'equal halves, whatever they hold');
    }
    assert.equal(parts[2].type, 'ScrollView');
    // The header shares the top half, so the button is centred on the whole screen below the
    // status bar, not pushed down by the header.
    const [header, top] = parts[0].children;
    assert.equal(flatten(header.props.style).minHeight, 56);
    assert.equal(top.type, 'ScrollView');
    assert.equal(flatten(top.props.style).flex, 1);
    assert.equal(flatten(stage.props.style).flex, 1);
    const screen = stage.parent;
    assert.equal(screen.type, 'SafeAreaView');
    assert.deepEqual(screen.children.filter((x) => x.type === 'View'), [stage], 'nothing above the stage');
    assert.deepEqual(flatten(hero.parent.props.style), { alignItems: 'center' }, 'centred left to right');
    const text = JSON.stringify(tree.toJSON());
    assert.doesNotMatch(text, /Keep Yap open/, 'no "keep Yap open" hint');
    await act(async () => tree.unmount());
  }
});

test('the YAP button is green to go live, red while live, and the same size either way', async () => {
  const { HeroButton } = load('src/components/live/hero-button.tsx');
  const colors = tokens.palette.light;
  const cases = [
    { live: false, fill: colors.green, text: colors.onGreen, label: 'Go live' },
    { live: true, fill: colors.destructive, text: colors.onDestructive, label: 'Stop being live' },
  ];
  const shapes = [];
  for (const { live, fill: expected, text, label } of cases) {
    const tree = await render(React.createElement(HeroButton, { live, timeLeft: '30 min left', onPress() {} }));
    const fill = tree.root.findAll((x) => x.type === 'View' && flatten(x.props.style).backgroundColor !== undefined)[0];
    const style = flatten(fill.props.style);
    assert.equal(style.backgroundColor, expected);
    assert.equal(tree.root.findByType('Pressable').props.accessibilityLabel, label);
    for (const word of tree.root.findAllByType('AppText')) assert.equal(flatten(word.props.style).color, text);
    shapes.push([style.width, style.height]);
    await act(async () => tree.unmount());
  }
  assert.deepEqual(shapes[1], shapes[0]);
});
