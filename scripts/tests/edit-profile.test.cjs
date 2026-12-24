// Render the real Edit profile screens (the layout, the main editor and each part's editor)
// with platform services, the photo picker and the store stubbed, and check that editing,
// previewing and saving keep the profile rules.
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

const tokens = (() => {
  const module = { exports: {} };
  vm.runInNewContext(transpile(path.join(root, 'src/theme/tokens.ts')), { module, exports: module.exports });
  return module.exports;
})();

let state;
let saved;
let saveError;
let alerts;
let navigation;
let picks;
// The screen the stubbed Stack shows, so one layout (and its draft) can move between screens.
let screen;

const primitives = ['View', 'Text', 'TextInput', 'Pressable', 'ScrollView', 'KeyboardAvoidingView', 'ActivityIndicator', 'Switch'];
const mocks = {
  'react-native': {
    ...Object.fromEntries(primitives.map((name) => [name, name])),
    StyleSheet: { create: (x) => x, absoluteFill: {}, hairlineWidth: 1 },
    Alert: { alert: (title, message) => alerts.push({ title, message }) },
    Platform: { OS: 'ios' },
  },
  'react-native-reanimated': {
    __esModule: true,
    default: { View: 'Animated.View', createAnimatedComponent: () => 'AnimatedPressable' },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: (value) => ({ value }),
    withTiming: () => 0,
    interpolateColor: () => null,
  },
  'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
  'expo-haptics': { selectionAsync() {}, impactAsync() {}, ImpactFeedbackStyle: { Medium: 'medium' } },
  'expo-image': { Image: 'Image' },
  '@expo/vector-icons/Ionicons': 'Ionicons',
  'expo-router': {
    router: {
      push: (route) => navigation.push(route),
      back: () => navigation.push('back'),
    },
    Stack: Object.assign(() => React.createElement(screen), { Screen: () => null }),
  },
  '@/theme': { useTheme: () => ({ ...tokens, colors: tokens.palette.light, scheme: 'light' }) },
  '@/state/store': {
    useStore: (select) => select(state),
    saveProfile: async (values) => {
      if (saveError) throw new Error(saveError);
      saved.push(values);
    },
  },
  '@/lib/pick-photos': {
    pickOnePhoto: async (options) => {
      picks.calls.push({ one: options ?? {} });
      return picks.next.shift() ?? null;
    },
    pickPhotos: async (limit) => {
      picks.calls.push({ many: limit });
      return picks.next.splice(0, limit);
    },
  },
  '@/components/profile/person-profile': { PersonProfile: 'PersonProfile' },
};

const cache = new Map();
function resolve(id) {
  const base = path.join(root, 'src', id.slice(2));
  for (const candidate of [`${base}.tsx`, `${base}.ts`]) {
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

const route = (name) => load(path.join(root, `src/app/(app)/edit-profile/${name}.tsx`)).default;
const Layout = route('_layout');

async function open(name) {
  screen = route(name);
  let tree;
  await act(async () => {
    tree = create(React.createElement(Layout));
  });
  return tree;
}

/** Moves the same layout (and so the same draft) to another screen. */
async function go(tree, name) {
  screen = route(name);
  await act(async () => tree.update(React.createElement(Layout)));
}

const byLabel = (tree, label) => tree.root.find((x) => x.props.accessibilityLabel === label && x.props.onPress);
const press = (tree, label) => act(async () => byLabel(tree, label).props.onPress());
const pressButton = (tree, label) =>
  act(async () => tree.root.find((x) => x.type === 'AnimatedPressable' && x.props.accessibilityLabel === label).props.onPress());
const text = (tree) => JSON.stringify(tree.toJSON());

beforeEach(() => {
  saved = [];
  saveError = null;
  alerts = [];
  navigation = [];
  picks = { next: [], calls: [] };
  state = {
    profile: {
      id: 'me',
      firstName: 'Sam',
      lastName: 'Khanna',
      gender: 'non-binary',
      showGender: false,
      intro: 'Ask me about pottery.',
      interests: ['Art', 'Coffee'],
      photoUri: 'https://photos.test/main',
      photos: ['https://photos.test/two', 'https://photos.test/three'],
      isAdult: true,
    },
    availability: { note: 'Blue jumper' },
  };
});

test('the photo grid puts the profile picture first as Main, then all six extra slots', async () => {
  const tree = await open('index');
  const tiles = tree.root
    .findAll((x) => typeof x.props.accessibilityLabel === 'string' && /^(Replace|Add) /.test(x.props.accessibilityLabel))
    .map((x) => x.props.accessibilityLabel);
  assert.deepEqual(tiles, [
    'Replace main photo',
    'Replace photo 2',
    'Replace photo 3',
    'Add photo 4, required',
    'Add photo 5, required',
    'Add photo 6',
    'Add photo 7',
  ]);
  assert.match(text(tree), /"Main"/);
  assert.match(text(tree), /"3 of 7"/);

  await press(tree, 'Remove photo 2');
  assert.match(text(tree), /"2 of 7"/);
  assert.equal(byLabel(tree, 'Replace photo 2').findByType('Image').props.source.uri, 'https://photos.test/three');

  picks.next = ['file:///new-main.jpg'];
  await press(tree, 'Replace main photo');
  assert.deepEqual(picks.calls.at(-1), { one: { square: true } }, 'the profile picture keeps its square crop');
  assert.equal(byLabel(tree, 'Replace main photo').findByType('Image').props.source.uri, 'file:///new-main.jpg');

  picks.next = ['file:///a.jpg', 'file:///b.jpg'];
  await press(tree, 'Add photo 3, required');
  assert.deepEqual(picks.calls.at(-1), { many: 5 }, 'only as many as there are free slots');
  assert.match(text(tree), /"4 of 7"/);
});

test('the about rows, interests and title come from the profile and open their editors', async () => {
  const tree = await open('index');
  assert.match(text(tree), /"Sam"/, 'the title is the first name');
  assert.ok(byLabel(tree, 'Name, Sam Khanna'));
  assert.ok(byLabel(tree, 'Gender, Non-binary · Hidden'));
  assert.ok(byLabel(tree, 'Intro, Ask me about pottery.'));
  assert.match(text(tree), /"2 of 5 picked"/);
  await press(tree, 'Name, Sam Khanna');
  await press(tree, 'Gender, Non-binary · Hidden');
  await press(tree, 'Intro, Ask me about pottery.');
  await press(tree, 'Edit interests');
  assert.deepEqual(navigation, [
    '/edit-profile/name',
    '/edit-profile/gender',
    '/edit-profile/intro',
    '/edit-profile/interests',
  ]);
});

test('Done with missing parts says what to add and saves nothing', async () => {
  const tree = await open('index');
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, [{ title: 'Almost there', message: 'Add at least 4 more photos and at least 3 interests to save.' }]);
  assert.deepEqual(saved, []);
  assert.deepEqual(navigation, []);
});

test('Done saves the whole draft, keeps the 18+ answer from setup and goes back', async () => {
  state.profile.photos = ['a', 'b', 'c', 'd'].map((x) => `https://photos.test/${x}`);
  state.profile.interests = ['Art', 'Coffee', 'Books'];
  const tree = await open('index');
  await press(tree, 'Remove photo 5');
  picks.next = ['file:///e.jpg'];
  await press(tree, 'Add photo 5, required');
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, []);
  assert.deepEqual(saved, [
    {
      firstName: 'Sam',
      lastName: 'Khanna',
      gender: 'non-binary',
      showGender: false,
      intro: 'Ask me about pottery.',
      interests: ['Art', 'Coffee', 'Books'],
      photoUri: 'https://photos.test/main',
      photos: ['https://photos.test/a', 'https://photos.test/b', 'https://photos.test/c', 'file:///e.jpg'],
      isAdult: true,
    },
  ]);
  assert.deepEqual(navigation, ['back']);
});

test('a failed save shows the error and stays on the screen', async () => {
  state.profile.photos = ['a', 'b', 'c', 'd'].map((x) => `https://photos.test/${x}`);
  state.profile.interests = ['Art', 'Coffee', 'Books'];
  saveError = 'No connection.';
  const tree = await open('index');
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, [{ title: 'Could not save', message: 'No connection.' }]);
  assert.deepEqual(navigation, []);
});

test('Preview shows the public story of the unsaved draft, with the privacy rules', async () => {
  const tree = await open('index');
  await press(tree, 'Remove photo 2');
  await press(tree, 'Preview');
  const person = tree.root.findByType('PersonProfile').props.person;
  assert.equal(person.firstName, 'Sam');
  assert.equal(person.lastName, 'Khanna');
  assert.equal(person.gender, null, 'gender stays hidden when it is not shown on the profile');
  assert.deepEqual(person.photos, ['https://photos.test/three'], 'the preview follows unsaved edits');
  assert.equal(person.note, 'Blue jumper');
  assert.equal(tree.root.findAll((x) => x.props.accessibilityLabel === 'Remove main photo').length, 0);
  await press(tree, 'Edit');
  assert.equal(tree.root.findAllByType('PersonProfile').length, 0);
});

test('each editor keeps its change on Done and drops it on Back', async () => {
  const tree = await open('name');
  const firstName = () => tree.root.findAllByType('TextInput')[0];
  await act(async () => firstName().props.onChangeText('Samira'));
  await pressButton(tree, 'Done');
  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Name, Samira Khanna'));
  assert.match(text(tree), /"Samira"/);

  await go(tree, 'name');
  await act(async () => firstName().props.onChangeText('Nobody'));
  await press(tree, 'Back');
  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Name, Samira Khanna'), 'Back drops the change');

  await go(tree, 'gender');
  await pressButton(tree, 'Woman');
  await act(async () => tree.root.findByType('Switch').props.onValueChange(true));
  await pressButton(tree, 'Done');
  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Gender, Woman · Shown on profile'));

  await go(tree, 'intro');
  await act(async () => tree.root.findByType('TextInput').props.onChangeText('Film cameras and coffee.'));
  await pressButton(tree, 'Done');
  await go(tree, 'interests');
  await pressButton(tree, 'Books');
  await pressButton(tree, 'Done');
  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Intro, Film cameras and coffee.'));
  assert.match(text(tree), /"3 of 5 picked"/);
  assert.deepEqual(navigation, ['back', 'back', 'back', 'back', 'back']);
});
