// The live duration box: run the real reader for typed minutes, the shared duration field and
// both screens that use it (Live preferences and the last profile setup step), with the store,
// navigation and screen chrome stubbed, and check that only 5 to 60 whole minutes can be saved.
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

let saved; // what saveLivePreferences was called with
let footer; // the props of the screen's Save button, or the setup step's Finish
let state;

const mocks = {
  'react-native': {
    View: 'View',
    Text: 'Text',
    TextInput: 'TextInput',
    StyleSheet: { create: (x) => x },
    useColorScheme: () => 'light',
    Alert: { alert() {} },
  },
  'expo-router': { router: { back() {}, push() {} } },
  '@expo/vector-icons/Ionicons': 'Ionicons',
  '@/state/store': {
    useStore: (select) => select(state),
    saveLivePreferences: async (preferences) => saved.push(preferences),
    saveProfile: async () => {},
  },
  '@/state/profile-draft': {
    SETUP_STEPS: 7,
    useProfileDraft: () => ({ draft: { gender: 'woman', photoUri: 'file://me.jpg', photos: ['a', 'b', 'c', 'd'], firstName: 'Ana', lastName: '', intro: '' } }),
  },
  '@/components/ui/screen': {
    KeyboardFieldContext: React.createContext(null),
    Screen: ({ children, footer: button }) => React.createElement('Screen', null, children, button),
  },
  '@/components/ui/button': {
    Button: (props) => {
      footer = props;
      return null;
    },
    IconButton: 'IconButton',
  },
  '@/components/profile/setup-step': {
    SetupStep: ({ children, canContinue, onNext }) => {
      footer = { disabled: !canContinue, onPress: onNext };
      return React.createElement('SetupStep', null, children);
    },
  },
  '@/components/ui/top-bar': { TopBar: 'TopBar' },
  '@/components/ui/screen-header': { ScreenHeader: 'ScreenHeader' },
  '@/components/ui/info-note': { InfoNote: 'InfoNote' },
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

const { draftFromPreferences, preferencesFromDraft, readLiveMinutes } = load(resolve('@/lib/live-duration'));
const { DurationField } = load(resolve('@/components/live/duration-field'));
const tokens = load(resolve('@/theme/tokens'));
const LivePreferences = load(path.join(root, 'src/app/(app)/live-preferences.tsx')).default;
const SetupLivePreferences = load(path.join(root, 'src/app/profile-setup/live-preferences.tsx')).default;
const colors = tokens.palette.light;

beforeEach(() => {
  saved = [];
  footer = null;
  state = { livePreferences: { minutes: 30, note: '' }, availability: null };
});

// The entries the box must handle: the edges of the range, just outside them, nothing and letters.
const ENTRIES = [
  ['4', null],
  ['5', 5],
  ['60', 60],
  ['61', null],
  ['', null],
  ['abc', null],
];

test('typed minutes are read as whole minutes from 5 to 60, and anything else as unusable', () => {
  for (const [text, minutes] of ENTRIES) assert.equal(readLiveMinutes(text), minutes, `"${text}"`);
  // Every whole minute in the range is allowed, not only multiples of five.
  for (let minutes = 5; minutes <= 60; minutes++) assert.equal(readLiveMinutes(String(minutes)), minutes);
  assert.equal(readLiveMinutes(' 17 '), 17);
  assert.equal(readLiveMinutes('05'), 5);
  for (const text of ['0', '3a', '30.5', '-5', '1e1', '120', '   ']) assert.equal(readLiveMinutes(text), null, `"${text}"`);
});

test('an edited preference can only become one to save when its minutes are usable', () => {
  assert.deepEqual(draftFromPreferences({ minutes: 45, note: 'Cafe' }), { minutes: '45', note: 'Cafe' });
  for (const [text, minutes] of ENTRIES) {
    const expected = minutes === null ? null : { minutes, note: 'Cafe' };
    assert.deepEqual(preferencesFromDraft({ minutes: text, note: 'Cafe' }), expected, `"${text}"`);
  }
});

/** Renders the duration field holding its own typed text, like the screens do. */
async function openField(initial = '30') {
  function Host() {
    const [value, setValue] = React.useState(initial);
    return React.createElement(DurationField, { value, onChange: setValue });
  }
  let tree;
  await act(async () => {
    tree = create(React.createElement(Host));
  });
  const input = () => tree.root.find((node) => node.type === 'TextInput');
  const texts = () => tree.root.findAll((node) => node.type === 'Text').map((node) => [].concat(node.props.children).join(''));
  const style = () => Object.assign({}, ...[].concat(input().props.style));
  return {
    input,
    texts,
    note: () => texts().at(-1),
    border: () => style().borderColor,
    type: (text) => act(async () => input().props.onChangeText(text)),
    focus: () => act(async () => input().props.onFocus()),
    blur: () => act(async () => input().props.onBlur()),
  };
}

test('the box is one short row: label, a narrow number field and "min", with the range under it', async () => {
  const field = await openField('30');
  const input = field.input().props;
  assert.equal(input.value, '30');
  assert.equal(input.inputMode, 'numeric');
  assert.equal(input.maxLength, 3);
  assert.equal(input.accessibilityLabel, 'Duration in minutes');
  assert.equal(input.accessibilityHint, 'From 5 to 60 minutes.');
  const style = Object.assign({}, ...[].concat(input.style));
  assert.equal(style.width, tokens.size.numberField);
  assert.equal(style.height, tokens.layout.touchTarget);
  assert.deepEqual(field.texts(), ['Duration', 'min', '5 to 60 minutes']);
  // "min" is not read out a second time, since the label already says minutes.
  const unit = field.texts().indexOf('min');
  const unitNode = field.input().parent.findAll((node) => node.type === 'Text')[unit];
  assert.equal(unitNode.props['aria-hidden'], true);
  assert.equal(field.border(), colors.inputBorder);
});

test('4, 61, empty and letters show the allowed range as an error, while 5 and 60 do not', async () => {
  const field = await openField('30');
  for (const [text, minutes] of ENTRIES) {
    await field.type(text);
    if (minutes === null) {
      assert.equal(field.note(), 'Enter whole minutes from 5 to 60.', `"${text}"`);
      assert.equal(field.border(), colors.destructive, `"${text}"`);
      assert.equal(field.input().props.accessibilityHint, 'Enter whole minutes from 5 to 60.');
    } else {
      assert.equal(field.note(), '5 to 60 minutes', `"${text}"`);
      assert.equal(field.border(), colors.inputBorder, `"${text}"`);
    }
  }
});

test('while typing, an empty box or one digit waits for the box to be left before it is flagged', async () => {
  const field = await openField('30');
  await field.focus();
  assert.equal(field.border(), colors.green);
  await field.type('');
  assert.equal(field.note(), '5 to 60 minutes');
  await field.type('4'); // on the way to 45
  assert.equal(field.note(), '5 to 60 minutes');
  await field.type('45');
  assert.equal(field.note(), '5 to 60 minutes');
  await field.type('61'); // can never become good by typing more
  assert.equal(field.note(), 'Enter whole minutes from 5 to 60.');
  await field.type('a');
  assert.equal(field.note(), 'Enter whole minutes from 5 to 60.');
  await field.type('4');
  await field.blur();
  assert.equal(field.note(), 'Enter whole minutes from 5 to 60.');
  assert.equal(field.border(), colors.destructive);
});

// The screens also have the note field, so the duration box is found by its label.
const durationBox = (tree) =>
  tree.root.find((node) => node.type === 'TextInput' && node.props.accessibilityLabel === 'Duration in minutes');

async function typeOn(tree, text) {
  await act(async () => durationBox(tree).props.onChangeText(text));
}

test('Live preferences saves 5 and 60 but never 4, 61, an empty box or letters', async () => {
  for (const [text, minutes] of ENTRIES) {
    saved = [];
    let tree;
    await act(async () => {
      tree = create(React.createElement(LivePreferences));
    });
    assert.equal(footer.disabled, false, 'the saved 30 can be saved as it is');
    await typeOn(tree, text);
    assert.equal(footer.disabled, minutes === null, `Save for "${text}"`);
    // Even a press that gets through a disabled button saves nothing out of range.
    await act(async () => footer.onPress());
    if (minutes === null) {
      assert.deepEqual(saved, [], `"${text}" was not saved`);
    } else {
      assert.deepEqual(saved, [{ minutes, note: '' }]);
    }
  }
});

test('Live preferences opens on the saved length, and any whole minute in range can be saved', async () => {
  state.livePreferences = { minutes: 45, note: 'Cafe' };
  let tree;
  await act(async () => {
    tree = create(React.createElement(LivePreferences));
  });
  assert.equal(durationBox(tree).props.value, '45');
  await typeOn(tree, '17');
  await act(async () => footer.onPress());
  assert.deepEqual(saved, [{ minutes: 17, note: 'Cafe' }]);
});

test('the last profile setup step uses the same box and only finishes with a usable length', async () => {
  for (const [text, minutes] of ENTRIES) {
    saved = [];
    let tree;
    await act(async () => {
      tree = create(React.createElement(SetupLivePreferences));
    });
    assert.equal(durationBox(tree).props.value, '30');
    await typeOn(tree, text);
    assert.equal(footer.disabled, minutes === null, `Finish for "${text}"`);
    await act(async () => footer.onPress());
    if (minutes === null) {
      assert.deepEqual(saved, [], `"${text}" was not saved`);
    } else {
      assert.deepEqual(saved, [{ minutes, note: '' }]);
    }
  }
});
