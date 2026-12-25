// Render the real profile components with platform and network boundaries stubbed.
// Run with Node; no simulator, account or private photos are needed.
/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { beforeEach, test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
const buttons = new Map();
let state;
let preview;
let photoReads;
let navigation;
let answers;

function box({ children, accessibilityLabel, accessibilityRole }) {
  return React.createElement('div', { 'aria-label': accessibilityLabel, role: accessibilityRole }, children);
}

function button({ label, onPress, disabled }) {
  buttons.set(label, { press: onPress, disabled });
  return React.createElement('button', { disabled, 'aria-label': label }, label);
}

const mocks = {
  react: {
    ...React,
    useState: () => [
      preview,
      (value) => {
        preview = value;
      },
    ],
  },
  'react-native': {
    View: box,
    Text: box,
    StyleSheet: { create: (styles) => styles },
    useColorScheme: () => 'light',
    Alert: { alert() {} },
  },
  'expo-image': {
    Image: ({ source, accessibilityLabel }) =>
      React.createElement('img', { src: source.uri, alt: accessibilityLabel }),
  },
  '@expo/vector-icons/Ionicons': () => null,
  'expo-haptics': {
    notificationAsync() {},
    NotificationFeedbackType: { Success: 'success' },
  },
  'expo-router': {
    router: {
      push: (route) => {
        navigation = route;
      },
      back() {},
      replace: (route) => {
        navigation = route;
      },
    },
    useLocalSearchParams: () => ({ id: 'other' }),
  },
  '@/state/store': {
    useStore: (select) => select(state),
    sayHi: async () => {},
    respondToIncoming: (accept) => {
      answers.push(accept);
    },
    expireIncoming() {},
  },
  '@/hooks/use-countdown': { useCountdown: () => 272_000 },
  '@/hooks/use-person-photos': {
    usePersonPhotos: (person) => {
      photoReads++;
      return person.photos;
    },
  },
  '@/components/ui/button': { Button: button, IconButton: button },
  '@/components/ui/screen': {
    Screen: ({ children, footer }) =>
      React.createElement('main', null, children, footer && React.createElement('footer', null, footer)),
  },
  '@/components/ui/empty-state': {
    EmptyState: ({ title }) => box({ children: title }),
  },
  '@/components/ui/skeleton': { Skeleton: box, SkeletonBlock: () => null },
  '@/components/ui/press-feedback': {
    AnimatedPressable: ({ accessibilityLabel, onPress, children }) => {
      buttons.set(accessibilityLabel, { press: onPress });
      return box({ children, accessibilityLabel });
    },
    useGuardedPress: (onPress) => ({ onPress }),
    usePressFeedback: () => ({}),
  },
  '@/components/safety/safety-menu': {
    SafetyMenu: ({ userId, firstName }) =>
      box({
        accessibilityLabel: `Safety for ${userId}`,
        children: `Report or block ${firstName}`,
      }),
  },
};

// TypeScript and @/ imports in this Expo project normally run through Metro.
// This small adapter lets Node render the same source without changing production bundling.
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    // Node's module loader supplies the path of a source file it is requiring.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (Object.hasOwn(mocks, request)) return mocks[request];
  if (request.startsWith('@/')) request = path.join(root, 'src', request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};

const { PersonProfile } = require('../../src/components/profile/person-profile');
const Profile = require('../../src/app/(app)/(tabs)/profile').default;
const Person = require('../../src/app/(app)/person/[id]').default;
const Incoming = require('../../src/app/(app)/incoming').default;
const { asSeenByOthers } = require('../../src/lib/format-person');
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

function person(overrides = {}) {
  return {
    id: 'other',
    firstName: 'Sam',
    lastName: 'Khanna',
    lastInitial: 'K',
    gender: 'non-binary',
    intro: 'Ask me about pottery.',
    interests: ['Art', 'Coffee'],
    prompts: [],
    photoUri: 'https://photos.test/main?token=signed',
    thumbUri: null,
    photos: [
      'https://photos.test/main?token=signed',
      'https://photos.test/two?token=signed',
      'https://photos.test/three?token=signed',
    ],
    photoPaths: ['private/raw/path'],
    note: 'Blue jumper',
    ...overrides,
  };
}

beforeEach(() => {
  buttons.clear();
  preview = false;
  photoReads = 0;
  navigation = null;
  answers = [];
  state = {
    profile: {
      ...person(),
      lastName: 'Khanna',
      showGender: false,
      isAdult: true,
    },
    availability: null,
    outgoing: null,
    chat: null,
    incoming: null,
    nearby: [person()],
  };
});

test('public story interleaves full photos and text, with signed URLs and accessible names', () => {
  const html = render(PersonProfile, { person: person() });
  assert.match(html, /Sam Khanna/);
  assert.doesNotMatch(html, /Sam K\./);
  assert.match(html, /Non-binary/);
  assert.match(html, /alt="Photo 1 of Sam"/);
  assert.match(html, /alt="Photo 3 of Sam"/);
  assert.ok(html.indexOf('<img src="https://photos.test/main?token') < html.indexOf('Ask me about pottery.'));
  assert.ok(html.indexOf('Ask me about pottery.') < html.indexOf('<img src="https://photos.test/two?token'));
  assert.ok(html.indexOf('<img src="https://photos.test/two?token') < html.indexOf('Interests: Art, Coffee'));
  assert.ok(
    html.indexOf('Interests: Art, Coffee') < html.indexOf('<img src="https://photos.test/three?token'),
  );
  assert.match(html, /Blue jumper/);
  assert.doesNotMatch(html, /private\/raw\/path|distance|latitude|longitude/);
  assert.equal(photoReads, 1);
});

test('missing photo, intro, interests, surname and hidden gender leave a usable profile', () => {
  const html = render(PersonProfile, {
    person: person({
      photoUri: null,
      photos: [],
      intro: ' ',
      interests: [],
      lastName: '',
      lastInitial: '',
      gender: null,
      note: '',
    }),
  });
  assert.match(html, /No photo of Sam yet/);
  assert.doesNotMatch(html, /Sam \.|Sam K/);
  assert.doesNotMatch(html, /A LITTLE ABOUT ME|THINGS I ENJOY|WHILE I|Non-binary|<img/);
});

test('one photo appears once, and an extra signed photo can be the hero when the main photo is missing', () => {
  const one = render(PersonProfile, { person: person({ photos: [] }) });
  assert.equal((one.match(/<img /g) ?? []).length, 1);
  const extra = render(PersonProfile, {
    person: person({
      photoUri: null,
      photos: ['https://photos.test/only?token=signed'],
    }),
  });
  assert.equal((extra.match(/<img /g) ?? []).length, 1);
  assert.match(extra, /alt="Photo 1 of Sam"/);
});

test('self-view has one Edit profile entry, the Settings gear, and can open preview', () => {
  const overview = render(Profile);
  assert.match(overview, /role="header">Profile</);
  assert.equal((overview.match(/aria-label="Edit profile"/g) ?? []).length, 1);
  assert.equal((overview.match(/aria-label="Settings"/g) ?? []).length, 1);
  assert.equal(buttons.has('Photos'), false);
  assert.equal(buttons.has('Interests'), false);
  buttons.get('Edit profile').press();
  assert.equal(navigation, '/edit-profile');
  navigation = null;
  buttons.get('Edit profile photo').press();
  assert.equal(navigation, '/edit-profile', 'the pencil on the photo opens Edit profile too');
  buttons.get('Settings').press();
  assert.equal(navigation, '/settings');
  buttons.get('Preview').press();
  const html = render(Profile);
  assert.match(html, /Profile preview/);
  assert.match(html, /Ask me about pottery\./);
  assert.match(html, /Photo 3 of Sam/);
  assert.match(html, /Sam Khanna/);
  assert.doesNotMatch(html, /Non-binary/);
  buttons.get('Back to my profile').press();
  assert.match(render(Profile), /Your Yap card/);
});

test('the Profile tab shows the name with nothing under it, and the Yap card', () => {
  let html = render(Profile);
  assert.match(html, /role="header">Sam Khanna</);
  // No gender or photo count line under the name, whether gender is shown or hidden.
  assert.doesNotMatch(html, /of 7 photos|Non-binary/);
  assert.match(html, /Your Yap card/);
  assert.match(html, /Ask me about pottery\./);
  assert.match(html, /aria-label="Interests: Art, Coffee"/);
  // Only 2 interests (3 are needed): not ready yet.
  assert.match(html, />Incomplete</);
  state.profile = {
    ...state.profile,
    showGender: true,
    photos: ['a', 'b', 'c', 'd'].map((x) => `https://photos.test/${x}?token=signed`),
    interests: ['Art', 'Coffee', 'Books'],
  };
  html = render(Profile);
  assert.doesNotMatch(html, /of 7 photos|Non-binary/);
  assert.match(html, />Ready</);
  assert.match(html, /<img src="https:\/\/photos.test\/b\?token=signed"/, 'the card shows the second photo, not the main one again');
});

const PROMPTS = [
  { prompt: 'ask-me-about', answer: 'Film cameras.' },
  { prompt: 'go-to-spot', answer: 'The library café.' },
  { prompt: 'say-hi-if', answer: 'You know a good bakery.' },
];

test('prompts weave between the photos, each prompt above its answer', () => {
  const html = render(PersonProfile, {
    person: person({
      prompts: PROMPTS,
      photos: ['main', 'two', 'three', 'four', 'five'].map((x) => `https://photos.test/${x}?token=signed`),
    }),
  });
  const at = (needle) => {
    const index = html.indexOf(needle);
    assert.notEqual(index, -1, needle);
    return index;
  };
  const order = [
    'Ask me about pottery.',
    '<img src="https://photos.test/two',
    'Ask me about<',
    'Film cameras.',
    'Interests: Art, Coffee',
    '<img src="https://photos.test/three',
    'The library café.',
    '<img src="https://photos.test/four',
    'You know a good bakery.',
    '<img src="https://photos.test/five',
  ].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(html, /My go-to spot around here/);
});

test('a prompt this build does not know, or a blank answer, is left out', () => {
  const html = render(PersonProfile, {
    person: person({
      prompts: [{ prompt: 'from-a-newer-app', answer: 'Hidden.' }, { prompt: 'hot-take', answer: ' ' }, PROMPTS[0]],
    }),
  });
  assert.doesNotMatch(html, /Hidden\.|A hot take/);
  assert.match(html, /Film cameras\./);
});

test('the Yap card shows the first prompt, or suggests adding one without marking the profile incomplete', () => {
  state.profile = {
    ...state.profile,
    photos: ['a', 'b', 'c'].map((x) => `https://photos.test/${x}?token=signed`),
    interests: ['Art', 'Coffee', 'Books'],
  };
  let html = render(Profile);
  assert.match(html, />Ready</, 'prompts are optional');
  assert.match(html, /Prompts give people nearby an easy way to start a chat\./);
  buttons.get('Add a prompt').press();
  assert.equal(navigation, '/edit-profile');

  state.profile = { ...state.profile, prompts: PROMPTS };
  buttons.clear();
  html = render(Profile);
  assert.match(html, /Ask me about/);
  assert.match(html, /Film cameras\./);
  assert.doesNotMatch(html, /The library café/, 'only the first prompt');
  assert.equal(buttons.has('Add a prompt'), false);
});

test('self preview honors surname, no last name, gender visibility and live note privacy', () => {
  const profile = state.profile;
  const hidden = render(PersonProfile, { person: asSeenByOthers(profile, '') });
  assert.match(hidden, /Sam Khanna/);
  assert.doesNotMatch(hidden, /Sam K\.|Non-binary|Blue jumper/);
  const shown = render(PersonProfile, {
    person: asSeenByOthers({ ...profile, showGender: true }, 'Green coat'),
  });
  assert.match(shown, /Non-binary/);
  assert.match(shown, /Green coat/);
  const unnamed = render(PersonProfile, { person: asSeenByOthers({ ...profile, lastName: '' }, '') });
  assert.match(unnamed, />Sam</);
  assert.doesNotMatch(unnamed, /Sam \.|Sam K/);
});

test('unavailable people are never rendered or passed to the photo hook', () => {
  state.nearby = [];
  const html = render(Person);
  assert.match(html, /not live any more/);
  assert.doesNotMatch(html, /photos\.test|Say hi|Safety for/);
  assert.equal(photoReads, 0);
});

test('Say hi and safety remain reachable, and pending requests still disable a second request', () => {
  let html = render(Person);
  assert.match(html, /Report or block Sam Khanna/);
  assert.equal(buttons.get('Say hi').disabled, false);
  state.outgoing = { status: 'pending', to: person({ firstName: 'Lee' }) };
  html = render(Person);
  assert.match(html, /waiting for Lee Khanna/);
  assert.equal(buttons.get('Say hi').disabled, true);
});

test('existing chat rules keep Say hi hidden for the current or another active partner', () => {
  state.chat = { status: 'active', other: person() };
  assert.match(render(Person), /already chatting with Sam/);
  assert.equal(buttons.has('Say hi'), false);
  state.chat.other = person({ id: 'someone-else', firstName: 'Lee' });
  assert.match(render(Person), /Finish your chat with Lee first/);
  assert.equal(buttons.has('Say hi'), false);
});

test('incoming request shows the photo story with countdown, Accept and Not now pinned in the footer', () => {
  state.incoming = { id: 'request-1', from: person(), expiresAt: Date.now() + 272_000 };
  const html = render(Incoming);
  const [story, footer] = html.split('<footer>');
  assert.match(story, /Someone wants to chat/);
  assert.match(story, /Report or block Sam Khanna/);
  assert.match(story, /alt="Photo 3 of Sam"/);
  assert.match(story, /Ask me about pottery\./);
  assert.doesNotMatch(story, /to answer|Not now|Accept/);
  assert.match(footer, /4:32 to answer/);
  assert.match(footer, /aria-label="Not now"/);
  assert.match(footer, /aria-label="Accept"/);
  buttons.get('Not now').press();
  buttons.get('Accept').press();
  assert.deepEqual(answers, [false, true]);
});
