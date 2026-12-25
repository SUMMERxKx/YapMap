// The theme picked in Settings: run the real theme store, the saved copy on the phone, useTheme()
// and the Settings screen, with storage, the phone's own appearance switch and navigation
// stubbed, and check that the choice applies to the whole app, is remembered and falls back to
// the phone's setting.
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

// The phone: what it is set to, what was saved on it and what the app told its appearance switch.
let phoneScheme;
let platform;
let stored;
let storageFails;
let appearanceCalls;
let alerts;

const storage = {
  getItem: async (key) => {
    if (storageFails) throw new Error('storage unavailable');
    return stored.get(key) ?? null;
  },
  setItem: async (key, value) => {
    if (storageFails) throw new Error('storage unavailable');
    stored.set(key, value);
  },
};

const primitives = ['View', 'Text', 'Pressable'];
const mocks = {
  'react-native': {
    ...Object.fromEntries(primitives.map((name) => [name, name])),
    StyleSheet: { create: (x) => x },
    useColorScheme: () => phoneScheme,
    Appearance: { setColorScheme: (scheme) => appearanceCalls.push(scheme) },
    get Platform() {
      return { OS: platform };
    },
    Alert: { alert: (title, message) => alerts.push({ title, message }) },
    Linking: { openURL() {}, openSettings() {} },
  },
  '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
  'expo-haptics': { selectionAsync() {} },
  'expo-constants': { __esModule: true, default: { expoConfig: { version: '1.0.0' } } },
  'expo-router': { router: { push() {}, back() {} } },
  '@/state/store': { useStore: (select) => select({ blockedIds: [] }), signOut: async () => {} },
  '@/components/ui/button': { Button: 'Button', IconButton: 'IconButton' },
  '@/components/ui/list-row': { ListGroup: 'ListGroup', ListRow: 'ListRow' },
  '@/components/ui/screen': { Screen: 'Screen' },
  '@/components/ui/screen-header': { ScreenHeader: 'ScreenHeader' },
  '@/components/ui/top-bar': { TopBar: 'TopBar' },
};

function resolve(id) {
  const base = path.join(root, 'src', id.slice(2));
  for (const candidate of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.ts')]) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve ${id}`);
}

// A fresh copy of the app's modules, like a restart: the in-memory choice starts again from System.
function restart() {
  const cache = new Map();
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
  return {
    choice: load(resolve('@/theme/theme-choice')),
    saved: load(resolve('@/state/saved-theme')),
    theme: load(resolve('@/theme')),
    tokens: load(resolve('@/theme/tokens')),
    Settings: load(path.join(root, 'src/app/(app)/settings.tsx')).default,
  };
}

let app;
beforeEach(() => {
  phoneScheme = 'light';
  platform = 'ios';
  stored = new Map();
  storageFails = false;
  appearanceCalls = [];
  alerts = [];
  app = restart();
});

/** Renders a component that reads useTheme(), and returns what it saw last plus ways to change it. */
async function probeTheme() {
  let seen;
  function Probe() {
    seen = app.theme.useTheme();
    return null;
  }
  let tree;
  await act(async () => {
    tree = create(React.createElement(Probe));
  });
  return {
    get theme() {
      return seen;
    },
    choose: (choice) => act(async () => app.choice.setThemeChoice(choice)),
    // The phone's setting changed: React Native re-renders everything that reads it.
    phoneChanged: () => act(async () => tree.update(React.createElement(Probe))),
    unmount: () => act(async () => tree.unmount()),
  };
}

test('System follows the phone, and Light or Dark stay fixed whatever the phone does', () => {
  const { resolveScheme } = app.choice;
  assert.equal(resolveScheme('system', 'light'), 'light');
  assert.equal(resolveScheme('system', 'dark'), 'dark');
  assert.equal(resolveScheme('system', null), 'light');
  assert.equal(resolveScheme('system', undefined), 'light');
  assert.equal(resolveScheme('light', 'dark'), 'light');
  assert.equal(resolveScheme('dark', 'light'), 'dark');
  assert.equal(resolveScheme('dark', null), 'dark');
});

test('useTheme() hands out the palette for the choice, or for the phone on System', async () => {
  const { palette } = app.tokens;
  phoneScheme = 'dark';
  const probe = await probeTheme();
  assert.equal(probe.theme.scheme, 'dark');
  assert.deepEqual(probe.theme.colors, palette.dark);

  await probe.choose('light');
  assert.equal(probe.theme.scheme, 'light');
  assert.deepEqual(probe.theme.colors, palette.light);

  phoneScheme = 'light';
  await probe.phoneChanged();
  await probe.choose('dark');
  assert.equal(probe.theme.scheme, 'dark');
  assert.deepEqual(probe.theme.colors, palette.dark);

  // Back on System, a change of the phone's setting shows straight away.
  await probe.choose('system');
  assert.equal(probe.theme.scheme, 'light');
  phoneScheme = 'dark';
  await probe.phoneChanged();
  assert.equal(probe.theme.scheme, 'dark');
  await probe.unmount();
});

test('existing and new installs start on System and leave the phone alone', async () => {
  await app.saved.loadThemeChoice();
  assert.equal(app.choice.getThemeChoice(), 'system');
  assert.deepEqual(appearanceCalls, []);
});

test('an unknown saved value, or storage that cannot be read, falls back to System', async () => {
  const { parseThemeChoice } = app.saved;
  assert.equal(parseThemeChoice('dark'), 'dark');
  assert.equal(parseThemeChoice('light'), 'light');
  assert.equal(parseThemeChoice('system'), 'system');
  assert.equal(parseThemeChoice('sepia'), 'system');
  assert.equal(parseThemeChoice(null), 'system');
  assert.equal(parseThemeChoice(undefined), 'system');

  stored.set('yap.theme', 'sepia');
  await app.saved.loadThemeChoice();
  assert.equal(app.choice.getThemeChoice(), 'system');

  storageFails = true;
  app = restart();
  await assert.doesNotReject(app.saved.loadThemeChoice());
  assert.equal(app.choice.getThemeChoice(), 'system');
});

test('a choice applies at once, is saved on the phone and comes back after a restart', async () => {
  await app.saved.chooseTheme('dark');
  assert.equal(app.choice.getThemeChoice(), 'dark');
  assert.equal(stored.get('yap.theme'), 'dark');
  assert.deepEqual(appearanceCalls, ['dark']);

  app = restart();
  appearanceCalls = [];
  assert.equal(app.choice.getThemeChoice(), 'system');
  await app.saved.loadThemeChoice();
  assert.equal(app.choice.getThemeChoice(), 'dark');
  // The phone's own alerts, keyboard and map are switched too, before the first screen.
  assert.deepEqual(appearanceCalls, ['dark']);

  await app.saved.chooseTheme('system');
  assert.equal(stored.get('yap.theme'), 'system');
  assert.deepEqual(appearanceCalls, ['dark', 'unspecified']);
});

test('the choice is kept per phone, not per account', async () => {
  await app.saved.chooseTheme('light');
  assert.deepEqual([...stored.keys()], ['yap.theme']);
});

test('on the web only Yap changes, since there is no phone appearance switch', async () => {
  platform = 'web';
  await app.saved.chooseTheme('dark');
  assert.equal(app.choice.getThemeChoice(), 'dark');
  assert.deepEqual(appearanceCalls, []);
});

function findByLabel(tree, label) {
  return tree.root.find((node) => node.props.accessibilityLabel === label && typeof node.type === 'string');
}

function textOf(tree) {
  return tree.root
    .findAll((node) => node.type === 'Text')
    .map((node) => [].concat(node.props.children).join(''))
    .join('\n');
}

test('Settings shows the theme switch first and changes the whole app from it', async () => {
  let tree;
  await act(async () => {
    tree = create(React.createElement(app.Settings));
  });

  const text = textOf(tree);
  assert.ok(text.indexOf('APPEARANCE') < text.indexOf('ACCOUNT'), 'Appearance comes before Account');
  assert.match(text, /Matches your phone's light or dark setting\./);

  // Screen readers hear a setting with three radio buttons, System checked.
  const group = findByLabel(tree, 'Theme');
  assert.equal(group.props.accessibilityRole, 'radiogroup');
  const radio = (label) => findByLabel(tree, label);
  assert.equal(radio('System').props.accessibilityRole, 'radio');
  assert.deepEqual(radio('System').props.accessibilityState, { checked: true });
  assert.deepEqual(radio('Dark').props.accessibilityState, { checked: false });

  await act(async () => {
    radio('Dark').props.onPress();
  });
  assert.equal(app.choice.getThemeChoice(), 'dark');
  assert.equal(stored.get('yap.theme'), 'dark');
  assert.deepEqual(radio('Dark').props.accessibilityState, { checked: true });
  assert.deepEqual(radio('System').props.accessibilityState, { checked: false });
  assert.match(textOf(tree), /Yap stays dark, whatever your phone is set to\./);

  // Settings itself is now drawn with the dark palette.
  const caption = tree.root.find((node) => node.type === 'Text' && /Yap stays dark/.test([].concat(node.props.children).join('')));
  const captionColor = [].concat(caption.props.style).find((style) => style && style.color).color;
  assert.equal(captionColor, app.tokens.palette.dark.textSecondary);

  await act(async () => {
    radio('Light').props.onPress();
  });
  assert.equal(app.choice.getThemeChoice(), 'light');
  assert.match(textOf(tree), /Yap stays light, whatever your phone is set to\./);
  assert.deepEqual(alerts, []);
});

test('Settings says so when the choice cannot be saved, but still applies it for now', async () => {
  let tree;
  await act(async () => {
    tree = create(React.createElement(app.Settings));
  });
  storageFails = true;
  await act(async () => {
    findByLabel(tree, 'Dark').props.onPress();
  });
  assert.equal(app.choice.getThemeChoice(), 'dark');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].title, 'Could not save your theme');
});
