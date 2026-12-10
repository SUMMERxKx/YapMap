// Render the real profile components with platform and network boundaries stubbed.
// Run with Node; no simulator, account or private photos are needed.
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
  'expo-haptics': {},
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
  },
  '@/hooks/use-person-photos': {
    usePersonPhotos: (person) => {
      photoReads++;
      return person.photos;
    },
  },
  '@/components/ui/button': { Button: button, IconButton: button },
  '@/components/ui/screen': {
    Screen: ({ children, footer }) => React.createElement('main', null, children, footer),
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
const { asSeenByOthers } = require('../../src/lib/format-person');
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

function person(overrides = {}) {
  return {
    id: 'other',
    firstName: 'Sam',
    lastInitial: 'K',
    gender: 'non-binary',
    intro: 'Ask me about pottery.',
    interests: ['Art', 'Coffee'],
    photoUri: 'https://photos.test/main?token=signed',
    thumbUri: null,
    photos: ['https://photos.test/two?token=signed', 'https://photos.test/three?token=signed'],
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
  assert.match(html, /Sam K\./);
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
      lastInitial: '',
      gender: null,
      note: '',
    }),
  });
  assert.match(html, /No photo of Sam yet/);
  assert.doesNotMatch(html, /Sam \./);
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

test('self-view preserves edit, photos, interests and settings access and can open preview', () => {
  render(Profile);
  for (const label of ['Edit profile', 'Photos', 'Interests']) {
    buttons.get(label).press();
    assert.equal(navigation, '/edit-profile');
  }
  buttons.get('Settings').press();
  assert.equal(navigation, '/settings');
  buttons.get('Preview profile').press();
  const html = render(Profile);
  assert.match(html, /Profile preview/);
  assert.match(html, /Ask me about pottery\./);
  assert.match(html, /Photo 3 of Sam/);
  assert.doesNotMatch(html, /Khanna|Non-binary/);
  buttons.get('Back to my profile').press();
  assert.match(render(Profile), /My profile/);
});

test('self preview honors gender visibility, no last name, and live note privacy', () => {
  const profile = { ...state.profile, lastName: undefined };
  const hidden = render(PersonProfile, { person: asSeenByOthers(profile, '') });
  assert.doesNotMatch(hidden, /Non-binary|Blue jumper|Sam \./);
  const shown = render(PersonProfile, {
    person: asSeenByOthers({ ...profile, showGender: true }, 'Green coat'),
  });
  assert.match(shown, /Non-binary/);
  assert.match(shown, /Green coat/);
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
  assert.match(html, /Report or block Sam K\./);
  assert.equal(buttons.get('Say hi').disabled, false);
  state.outgoing = { status: 'pending', to: person({ firstName: 'Lee' }) };
  html = render(Person);
  assert.match(html, /waiting for Lee K\./);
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
