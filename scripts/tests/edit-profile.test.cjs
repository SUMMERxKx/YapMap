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
let params;
// The screen the stubbed Stack shows, so one layout (and its draft) can move between screens.
let screen;

const primitives = ['View', 'Text', 'TextInput', 'Pressable', 'ScrollView', 'KeyboardAvoidingView', 'ActivityIndicator', 'Switch'];
const mocks = {
  'react-native': {
    ...Object.fromEntries(primitives.map((name) => [name, name])),
    StyleSheet: { create: (x) => x, absoluteFill: {}, hairlineWidth: 1 },
    Alert: {
      alert: (title, message, buttons, options) =>
        alerts.push(buttons ? { title, message, buttons, options } : { title, message }),
    },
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
      replace: (route) => navigation.push({ replace: route }),
      back: () => navigation.push('back'),
    },
    useLocalSearchParams: () => params,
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
    pickOnePhoto: async () => {
      picks.calls.push('one');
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
  params = {};
  state = {
    profile: {
      id: 'me',
      firstName: 'Sam',
      lastName: 'Khanna',
      gender: 'non-binary',
      showGender: false,
      intro: 'Ask me about pottery.',
      interests: ['Art', 'Coffee'],
      prompts: [],
      photos: ['https://photos.test/main', 'https://photos.test/two', 'https://photos.test/three'],
      isAdult: true,
    },
    availability: { note: 'Blue jumper' },
  };
});

const tileLabels = (tree) =>
  tree.root
    .findAll((x) => x.props.onPress && typeof x.props.accessibilityLabel === 'string' && /^(Main photo|Photo \d|Add (main )?photo)/.test(x.props.accessibilityLabel))
    .map((x) => x.props.accessibilityLabel);
const tileImage = (tree, label) => byLabel(tree, label).findByType('Image').props.source.uri;
/** Opens a photo's menu and picks one of its choices. */
async function choose(tree, tile, option) {
  await press(tree, tile);
  const menu = alerts.pop();
  assert.ok(menu.buttons, `${tile} opens a menu`);
  await act(async () => menu.buttons.find((button) => button.text === option).onPress());
  return menu;
}

test('the photo grid has 6 tiles, the first marked Main, and no separate profile picture', async () => {
  const tree = await open('index');
  assert.deepEqual(tileLabels(tree), ['Main photo', 'Photo 2', 'Photo 3', 'Add photo 4', 'Add photo 5', 'Add photo 6']);
  assert.match(text(tree), /"Main"/);
  assert.match(text(tree), /"3 of 6"/);

  await press(tree, 'Remove photo 2');
  assert.match(text(tree), /"2 of 6"/);
  assert.equal(tileImage(tree, 'Photo 2'), 'https://photos.test/three');
  assert.deepEqual(tileLabels(tree).slice(2), ['Add photo 3, required', 'Add photo 4', 'Add photo 5', 'Add photo 6']);

  picks.next = ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg', 'file:///d.jpg', 'file:///e.jpg'];
  await press(tree, 'Add photo 3, required');
  assert.deepEqual(picks.calls.at(-1), { many: 4 }, 'only as many as there are free tiles');
  assert.match(text(tree), /"6 of 6"/);
  assert.equal(tileLabels(tree).filter((label) => label.startsWith('Add')).length, 0, 'no room for a 7th');
});

test('Make main photo moves a photo to the front, and the rest keep their order', async () => {
  const tree = await open('index');
  const menu = await choose(tree, 'Photo 3', 'Make main photo');
  assert.deepEqual(menu.buttons.map((button) => button.text), ['Make main photo', 'Replace', 'Remove', 'Cancel']);
  assert.equal(menu.options?.cancelable, true, 'Android shows only 3 buttons, so Back or a tap outside must close the menu');
  assert.equal(tileImage(tree, 'Main photo'), 'https://photos.test/three');
  assert.equal(tileImage(tree, 'Photo 2'), 'https://photos.test/main');
  assert.equal(tileImage(tree, 'Photo 3'), 'https://photos.test/two');

  await press(tree, 'Main photo');
  assert.deepEqual(alerts.pop().buttons.map((button) => button.text), ['Replace', 'Remove', 'Cancel'], 'the main photo is already main');

  // Screen readers get the same choices on the tile itself.
  await act(async () => byLabel(tree, 'Photo 2').props.onAccessibilityAction({ nativeEvent: { actionName: 'makeMain' } }));
  assert.equal(tileImage(tree, 'Main photo'), 'https://photos.test/main');

  picks.next = ['file:///new.jpg'];
  await choose(tree, 'Photo 2', 'Replace');
  assert.deepEqual(picks.calls.at(-1), 'one');
  assert.equal(tileImage(tree, 'Photo 2'), 'file:///new.jpg');

  await choose(tree, 'Main photo', 'Remove');
  assert.equal(tileImage(tree, 'Main photo'), 'file:///new.jpg', 'removing the main photo makes the next one main');
});

test('the about rows, interests and title come from the profile and open their editors', async () => {
  const tree = await open('index');
  assert.match(text(tree), /"Sam"/, 'the title is the first name');
  assert.ok(byLabel(tree, 'Name, Sam Khanna'));
  assert.ok(byLabel(tree, 'Gender, Non-binary · Hidden'));
  assert.ok(byLabel(tree, 'Intro, Ask me about pottery.'));
  assert.match(text(tree), /"2 of 5 picked"/);
  assert.match(text(tree), /"0 of 3"/, 'the prompts section counts answers');
  await press(tree, 'Name, Sam Khanna');
  await press(tree, 'Gender, Non-binary · Hidden');
  await press(tree, 'Intro, Ask me about pottery.');
  await press(tree, 'Edit interests');
  await pressButton(tree, 'Add a prompt');
  assert.deepEqual(navigation, [
    '/edit-profile/name',
    '/edit-profile/gender',
    '/edit-profile/intro',
    '/edit-profile/interests',
    '/edit-profile/prompt-pick',
  ]);
});

test('Done with missing parts says what to add and saves nothing', async () => {
  state.profile.photos = state.profile.photos.slice(0, 2);
  const tree = await open('index');
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, [{ title: 'Almost there', message: 'Add at least 3 photos and at least 3 interests to save.' }]);
  assert.deepEqual(saved, []);
  assert.deepEqual(navigation, []);
});

test('Done saves the whole draft with 3 photos and no prompts, keeps the 18+ answer and goes back', async () => {
  state.profile.photos = ['main', 'a', 'b', 'c', 'd'].map((x) => `https://photos.test/${x}`);
  state.profile.interests = ['Art', 'Coffee', 'Books'];
  const tree = await open('index');
  await press(tree, 'Remove photo 5');
  picks.next = ['file:///e.jpg'];
  await press(tree, 'Add photo 5');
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
      prompts: [],
      photos: ['https://photos.test/main', 'https://photos.test/a', 'https://photos.test/b', 'https://photos.test/c', 'file:///e.jpg'],
      isAdult: true,
    },
  ]);
  assert.deepEqual(navigation, ['back']);
});

test('3 photos is enough to save, and 2 is not', async () => {
  state.profile.interests = ['Art', 'Coffee', 'Books'];
  const tree = await open('index');
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, []);
  assert.equal(saved.length, 1, '3 photos save');
  await press(tree, 'Remove photo 3');
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, [{ title: 'Almost there', message: 'Add at least 3 photos to save.' }]);
  assert.equal(saved.length, 1, '2 photos do not');
});

test('a failed save shows the error and stays on the screen', async () => {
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
  assert.deepEqual(person.photos, ['https://photos.test/main', 'https://photos.test/three'], 'the preview follows unsaved edits');
  assert.equal(person.photoUri, 'https://photos.test/main');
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

// Prompts ------------------------------------------------------------------------------------

const answerField = (tree) => tree.root.findByType('TextInput');
const typeAnswer = (tree, answer) => act(async () => answerField(tree).props.onChangeText(answer));

test('adding a prompt: pick it, answer it, and it shows on the editor and is saved', async () => {
  state.profile.interests = ['Art', 'Coffee', 'Books'];
  const tree = await open('prompt-pick');
  assert.match(text(tree), /"Conversation starters"/);
  assert.match(text(tree), /"Say hi"/);
  await press(tree, 'Ask me about');
  assert.deepEqual(navigation.at(-1), {
    replace: { pathname: '/edit-profile/prompt-answer', params: { prompt: 'ask-me-about' } },
  });

  params = { prompt: 'ask-me-about' };
  await go(tree, 'prompt-answer');
  assert.match(text(tree), /"Ask me about"/);
  assert.equal(answerField(tree).props.maxLength, 150);
  assert.equal(tree.root.findAll((x) => x.props.label === 'Remove prompt').length, 0, 'nothing to remove yet');
  await typeAnswer(tree, 'Film cameras.');
  await pressButton(tree, 'Done');
  assert.equal(navigation.at(-1), 'back');

  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Ask me about, Film cameras.'));
  assert.match(text(tree), /"1 of 3"/);
  await press(tree, 'Ask me about, Film cameras.');
  assert.deepEqual(navigation.at(-1), {
    pathname: '/edit-profile/prompt-answer',
    params: { prompt: 'ask-me-about', index: '0' },
  });
  await pressButton(tree, 'Done');
  assert.deepEqual(saved.at(-1).prompts, [{ prompt: 'ask-me-about', answer: 'Film cameras.' }]);
});

test('an answer needs visible text and at most 150 characters', async () => {
  params = { prompt: 'hot-take' };
  // A fresh screen each time, since Done ignores a second tap straight after the first.
  for (const answer of ['', '   ', 'x'.repeat(151)]) {
    const tree = await open('prompt-answer');
    await typeAnswer(tree, answer);
    await pressButton(tree, 'Done');
    assert.equal(alerts.pop()?.title, 'Add an answer', JSON.stringify(answer));
    await act(async () => tree.unmount());
  }
  assert.deepEqual(navigation, [], 'none of those are kept');
  const tree = await open('prompt-answer');
  await typeAnswer(tree, 'x'.repeat(150));
  await pressButton(tree, 'Done');
  assert.deepEqual(alerts, []);
  assert.deepEqual(navigation, ['back'], '150 characters is kept');
});

test('changing a prompt keeps the answer, and the picker hides prompts already answered', async () => {
  state.profile.prompts = [
    { prompt: 'ask-me-about', answer: 'Film cameras.' },
    { prompt: 'go-to-spot', answer: 'The library café.' },
  ];
  params = { prompt: 'ask-me-about', index: '0' };
  const tree = await open('prompt-answer');
  assert.equal(answerField(tree).props.value, 'Film cameras.');
  await typeAnswer(tree, 'Film cameras and coffee.');
  await pressButton(tree, 'Change prompt');
  assert.deepEqual(navigation.at(-1), {
    replace: { pathname: '/edit-profile/prompt-pick', params: { answer: 'Film cameras and coffee.', index: '0' } },
  });

  params = { answer: 'Film cameras and coffee.', index: '0' };
  await go(tree, 'prompt-pick');
  const rows = tree.root.findAll((x) => x.props.onPress && x.props.accessibilityRole === 'button').map((x) => x.props.accessibilityLabel);
  assert.ok(rows.includes('Ask me about'), 'the prompt being changed can be picked again');
  assert.ok(!rows.includes('My go-to spot around here'), 'another answered prompt is hidden');
  await press(tree, 'Teach me something about');
  assert.deepEqual(navigation.at(-1), {
    replace: {
      pathname: '/edit-profile/prompt-answer',
      params: { prompt: 'teach-me', index: '0', answer: 'Film cameras and coffee.' },
    },
  });

  params = { prompt: 'teach-me', index: '0', answer: 'Film cameras and coffee.' };
  await go(tree, 'prompt-answer');
  assert.equal(answerField(tree).props.value, 'Film cameras and coffee.');
  await pressButton(tree, 'Done');
  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Teach me something about, Film cameras and coffee.'), 'the answer moved to the new prompt');
  assert.ok(byLabel(tree, 'My go-to spot around here, The library café.'));
});

test('a prompt can be removed, and Back drops an unsaved answer', async () => {
  state.profile.prompts = [{ prompt: 'ask-me-about', answer: 'Film cameras.' }];
  params = { prompt: 'ask-me-about', index: '0' };
  const tree = await open('prompt-answer');
  await typeAnswer(tree, 'Something else.');
  await press(tree, 'Back');
  await go(tree, 'index');
  assert.ok(byLabel(tree, 'Ask me about, Film cameras.'), 'Back drops the change');

  await go(tree, 'prompt-answer');
  await pressButton(tree, 'Remove prompt');
  await go(tree, 'index');
  assert.equal(tree.root.findAll((x) => x.props.accessibilityLabel === 'Ask me about, Film cameras.').length, 0);
  assert.match(text(tree), /"0 of 3"/);
});

test('3 prompts is the most: no Add button, and the picker offers no more room', async () => {
  state.profile.prompts = [
    { prompt: 'ask-me-about', answer: 'One.' },
    { prompt: 'go-to-spot', answer: 'Two.' },
    { prompt: 'say-hi-if', answer: 'Three.' },
  ];
  const tree = await open('index');
  assert.match(text(tree), /"3 of 3"/);
  assert.equal(tree.root.findAll((x) => x.props.accessibilityLabel === 'Add a prompt').length, 0);

  // Even if a 4th answer screen were reached, the draft keeps 3.
  params = { prompt: 'fun-fact' };
  await go(tree, 'prompt-answer');
  await typeAnswer(tree, 'Four.');
  await pressButton(tree, 'Done');
  await go(tree, 'index');
  assert.equal(tree.root.findAll((x) => x.props.accessibilityLabel === "A fun fact most people don't know about me, Four.").length, 0);
  assert.match(text(tree), /"3 of 3"/);
});
