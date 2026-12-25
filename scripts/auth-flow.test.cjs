// Render the actual auth screens with platform services replaced; no accounts or emails are created.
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
const root = path.resolve(__dirname, '..');
const tokens = loadTokens();
function loadTokens() {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, 'src/theme/tokens.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports });
  return module.exports;
}

function harness(params = {}) {
  const calls = { push: [], replace: [], signUp: [], dismiss: 0, confirm: [], reset: [], signIn: [] };
  const draft = { firstName: '', lastName: '', gender: null, showGender: true, intro: '', interests: [], prompts: [], photos: [] };
  let signUpError = null;
  let signUpResult = 'code-sent';
  let supabaseSignUp = async () => ({ data: { user: null, session: null }, error: null });
  let platform = 'ios';
  const primitives = Object.fromEntries(
    ['View', 'TextInput', 'Pressable', 'ScrollView', 'KeyboardAvoidingView'].map((n) => [n, n]),
  );
  const mocks = {
    'expo-router': {
      router: { push: (v) => calls.push.push(v), replace: (v) => calls.replace.push(v), back() {} },
      useLocalSearchParams: () => params,
      useFocusEffect: (callback) => React.useEffect(callback, [callback]),
    },
    'react-native': {
      ...primitives,
      useWindowDimensions: () => ({ width: 375, height: 667 }),
      Keyboard: { dismiss: () => calls.dismiss++ },
      BackHandler: { addEventListener: () => ({ remove() {} }) },
      Linking: { openURL() {}, openSettings() {} },
      Alert: { alert() {} },
      StyleSheet: { create: (x) => x },
      Platform: {
        get OS() {
          return platform;
        },
      },
    },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-clipboard': { getStringAsync: async () => '12345678' },
    '@/theme': { useTheme: () => ({ ...tokens, colors: tokens.palette.light }) },
    '@/state/store': {
      signUp: async (...args) => {
        calls.signUp.push(args);
        if (signUpError) throw new Error(signUpError);
        return signUpResult;
      },
      confirmSignUp: async (...args) => calls.confirm.push(args),
      signInWithPassword: async (...args) => {
        calls.signIn.push(args);
        return 'unconfirmed';
      },
      useStore: (select) => select({ livePreferences: { minutes: 30, note: '' } }),
      saveLivePreferences: async () => {},
      saveProfile: async () => {},
    },
    '@/data/api': { requestPasswordReset: async (...args) => calls.reset.push(args), resendSignUpCode: async () => {} },
    './supabase-client': { supabase: { auth: { signUp: (...args) => supabaseSignUp(...args) } } },
    '@supabase/supabase-js': { isAuthRetryableFetchError: () => false },
    'expo-file-system': { File: class {} },
    'expo-image-manipulator': {},
    '@expo/vector-icons/Ionicons': 'Ionicons',
    '@/components/mascot/mascot': { Mascot: 'Mascot' },
    '@/components/brand/yap-logo': { YapLockup: 'YapLockup' },
    '@/components/live/live-preferences-fields': { LivePreferencesFields: 'LivePreferencesFields' },
    '@/components/ui/glass-backdrop': { GlassBackdrop: 'GlassBackdrop' },
    'expo-image-picker': {},
    '@/components/profile/avatar': { Avatar: 'Avatar' },
    '@/components/profile/photo-grid': { PhotoGrid: 'PhotoGrid' },
    '@/components/profile/prompts': { PromptEditor: 'PromptEditor' },
    '@/components/ui/chip': { Chip: 'Chip' },
    '@/components/ui/radio-option': { RadioOption: 'RadioOption' },
    '@/components/ui/toggle-row': { ToggleRow: 'ToggleRow' },
  };
  for (const [file, name] of [
    ['app-text', 'AppText'],
    ['button', 'Button'],
    ['info-note', 'InfoNote'],
    ['text-field', 'TextField'],
    ['password-field', 'PasswordField'],
  ]) {
    mocks[`@/components/ui/${file}`] = { [name]: name, ...(file === 'button' ? { IconButton: 'IconButton' } : {}) };
  }
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    function localRequire(id) {
      if (mocks[id]) return mocks[id];
      if (id.startsWith('./')) {
        const target = path.join(path.dirname(filename), id.slice(2));
        return load(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
      }
      if (id.startsWith('@/')) {
        const target = path.join(root, 'src', id.slice(2));
        return load(fs.existsSync(target + '.tsx') ? target + '.tsx' : target + '.ts');
      }
      return require(id);
    }
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename })(
      localRequire,
      module,
      module.exports,
    );
    return module.exports;
  }
  mocks['@/state/profile-draft'] = {
    ...load(path.join(root, 'src/state/profile-draft.tsx')),
    useProfileDraft: () => ({ draft, update: (p) => Object.assign(draft, p) }),
  };
  return {
    calls,
    draft,
    failSignUp: (message) => {
      signUpError = message;
    },
    signUpResult: (result) => {
      signUpResult = result;
    },
    supabaseSignUp: (answer) => {
      supabaseSignUp = async () => answer;
    },
    platform: (p) => {
      platform = p;
    },
    load,
    screen: (file) => load(path.join(root, `src/app/${file}.tsx`)).default,
  };
}
async function render(Component, options) {
  let tree;
  await act(async () => {
    tree = create(React.createElement(Component), options);
  });
  return tree;
}
const button = (tree, label) => tree.root.findAllByType('Button').find((x) => x.props.label === label);
const field = (tree, type, label) => tree.root.findAllByType(type).find((x) => x.props.label === label);
const progress = (tree) => {
  const bar = tree.root.findAll((x) => x.type === 'View' && x.props.accessibilityRole === 'progressbar')[0];
  return { ...bar.props.accessibilityValue, label: bar.props.accessibilityLabel };
};
// Profile setup screens in the order the Next buttons push them.
const SETUP_ROUTES = ['name', 'gender', 'about', 'prompts', 'interests', 'photos', 'live-preferences'];

test('welcome has only Create account and Sign in; no provider login', async () => {
  const h = harness();
  const tree = await render(h.screen('(auth)/welcome'));
  assert.deepEqual(
    tree.root.findAllByType('Button').map((x) => x.props.label),
    ['Create account', 'Sign in'],
  );
  await act(async () => button(tree, 'Create account').props.onPress());
  assert.deepEqual(h.calls.push, ['/sign-up']);
  await act(async () => tree.unmount());
});

test('email → password → code preserves email on Back, validates password, and pins consent', async () => {
  const h = harness();
  const tree = await render(h.screen('(auth)/sign-up'));
  assert.equal(button(tree, 'Next').props.disabled, true);
  assert.equal(field(tree, 'TextField', 'Email').props.autoFocus, undefined);
  await act(async () => field(tree, 'TextField', 'Email').props.onChangeText(' alex@example.com '));
  await act(async () => button(tree, 'Next').props.onPress());
  assert.equal(h.calls.signUp.length, 0);
  assert.equal(tree.root.findAllByType('TextField').length, 0);
  const screen = tree.root.findByType(h.load(path.join(root, 'src/components/ui/screen.tsx')).Screen);
  assert.ok(screen.props.footer.props.children[0], 'agreement is pinned with Next');
  await act(async () => tree.root.findByType('IconButton').props.onPress());
  assert.equal(field(tree, 'TextField', 'Email').props.value, ' alex@example.com ');
  await act(async () => button(tree, 'Next').props.onPress());
  await act(async () => field(tree, 'PasswordField', 'Password').props.onChangeText('short'));
  await act(async () => button(tree, 'Next').props.onPress());
  assert.match(field(tree, 'PasswordField', 'Password').props.error, /at least 8/);
  assert.equal(h.calls.signUp.length, 0);
  assert.equal(progress(tree).now, 2);
  await act(async () => field(tree, 'PasswordField', 'Password').props.onChangeText('valid-password'));
  await act(async () => button(tree, 'Next').props.onPress());
  assert.deepEqual(h.calls.signUp, [['alex@example.com', 'valid-password']]);
  assert.equal(h.calls.push[0].pathname, '/verify');
  assert.equal(h.calls.push[0].params.purpose, 'signup');
  await act(async () => tree.unmount());
});

test('signup verifies 8 digits and retains resend cooldown without autofocus', async () => {
  const h = harness({ email: 'alex@example.com', purpose: 'signup' });
  const tree = await render(h.screen('(auth)/verify'));
  const input = tree.root.findByType('TextInput');
  assert.equal(input.props.autoFocus, undefined);
  assert.equal(button(tree, 'Next').props.disabled, true);
  assert.equal(button(tree, 'Resend in 60s').props.disabled, true);
  await act(async () => input.props.onChangeText('1234'));
  assert.equal(h.calls.confirm.length, 0);
  await act(async () => input.props.onChangeText('12345678'));
  assert.deepEqual(h.calls.confirm, [['alex@example.com', '12345678']]);
  await act(async () => tree.unmount());
});

test('reset verification still passes its code to new-password without confirming signup', async () => {
  const h = harness({ email: 'alex@example.com', purpose: 'reset' });
  const tree = await render(h.screen('(auth)/verify'));
  await act(async () => tree.root.findByType('TextInput').props.onChangeText('12345678'));
  assert.equal(h.calls.confirm.length, 0);
  assert.equal(h.calls.push[0].pathname, '/new-password');
  assert.equal(h.calls.push[0].params.code, '12345678');
  await act(async () => tree.unmount());
});

test('first name required, last name optional, and keyboard opens only by user action', async () => {
  const h = harness();
  const tree = await render(h.screen('profile-setup/name'));
  assert.equal(button(tree, 'Next').props.disabled, true);
  for (const input of tree.root.findAllByType('TextField')) assert.equal(input.props.autoFocus, undefined);
  await act(async () => field(tree, 'TextField', 'First name').props.onChangeText('Alex'));
  await act(async () => tree.update(React.createElement(h.screen('profile-setup/name'))));
  assert.equal(field(tree, 'TextField', 'Last name (optional)').props.value, '');
  assert.equal(button(tree, 'Next').props.disabled, false);
  await act(async () => button(tree, 'Next').props.onPress());
  assert.deepEqual(h.calls.push, ['/profile-setup/gender']);
  await act(async () => tree.unmount());
});

test('compact screen avoids keyboard on iOS and Android with footer outside ScrollView', async () => {
  const h = harness();
  const { Screen } = h.load(path.join(root, 'src/components/ui/screen.tsx'));
  for (const os of ['ios', 'android']) {
    h.platform(os);
    const tree = await render(() =>
      React.createElement(Screen, { compact: true, scroll: true, footer: React.createElement('Next') }, 'Field'),
    );
    assert.ok(tree.root.findByType('KeyboardAvoidingView').props.behavior, `${os} keyboard avoidance is on`);
    assert.equal(tree.root.findByType('ScrollView').findAllByType('Next').length, 0);
    assert.equal(tree.root.findByType('KeyboardAvoidingView').findAllByType('Next').length, 1);
    await act(async () => tree.unmount());
  }
});

test('all public name shapes omit punctuation when last name is absent', () => {
  const h = harness();
  const { displayName } = h.load(path.join(root, 'src/lib/format-person.ts'));
  for (const lastName of ['', null, undefined]) assert.equal(displayName({ firstName: 'Alex', lastName }), 'Alex');
  for (const lastInitial of ['', null, undefined])
    assert.equal(displayName({ firstName: 'Alex', lastInitial }), 'Alex');
  assert.equal(displayName({ firstName: 'Alex', lastName: 'Morgan' }), 'Alex Morgan');
  assert.equal(displayName({ firstName: 'Alex', lastName: 'Morgan', lastInitial: 'M' }), 'Alex Morgan');
  // A server from before the full-name migration sends only the initial: show it without a dot.
  assert.equal(displayName({ firstName: 'Alex', lastName: '', lastInitial: 'M' }), 'Alex M');
});

test('sign in has no autofocus, keeps forgot-password and handles an unconfirmed account', async () => {
  const h = harness();
  const tree = await render(h.screen('(auth)/sign-in'));
  assert.equal(field(tree, 'TextField', 'Email').props.autoFocus, undefined);
  assert.equal(field(tree, 'PasswordField', 'Password').props.autoFocus, undefined);
  await act(async () => field(tree, 'TextField', 'Email').props.onChangeText('alex@example.com'));
  await act(async () => button(tree, 'Forgot password?').props.onPress());
  assert.equal(h.calls.push[0].pathname, '/forgot-password');
  assert.equal(h.calls.push[0].params.email, 'alex@example.com');
  await act(async () => field(tree, 'PasswordField', 'Password').props.onChangeText('valid-password'));
  await act(async () => button(tree, 'Sign in').props.onPress());
  assert.deepEqual(h.calls.signIn, [['alex@example.com', 'valid-password']]);
  assert.equal(h.calls.push[1].pathname, '/verify');
  assert.equal(h.calls.push[1].params.purpose, 'signup');
  await act(async () => tree.unmount());
});

test('keyboard resize scrolls the whole focused field, including its label and error', async () => {
  const h = harness();
  const { Screen } = h.load(path.join(root, 'src/components/ui/screen.tsx'));
  const { TextField } = h.load(path.join(root, 'src/components/ui/text-field.tsx'));
  const scrolls = [];
  let viewportHeight = 300;
  const tree = await render(
    () =>
      React.createElement(
        Screen,
        { compact: true, scroll: true },
        React.createElement(TextField, { label: 'Password', value: 'short', error: 'Use at least 8 characters.' }),
      ),
    {
      createNodeMock: (element) => {
        if (element.type === 'View') return { measureInWindow: (callback) => callback(0, 220, 300, 110) };
        if (element.type === 'ScrollView')
          return {
            measureInWindow: (callback) => callback(0, 0, 300, viewportHeight),
            scrollTo: (value) => scrolls.push(value.y),
          };
        return null;
      },
    },
  );
  await act(async () => tree.root.findByType('TextInput').props.onFocus({}));
  assert.equal(scrolls.at(-1), 38);
  viewportHeight = 200;
  await act(async () => tree.root.findByType('ScrollView').props.onLayout());
  assert.equal(scrolls.at(-1), 138);
  await act(async () => tree.unmount());
});

test('account steps count 1 to 3 of 3 through email, password and code', async () => {
  const h = harness({ email: 'alex@example.com', purpose: 'signup' });
  const signUp = await render(h.screen('(auth)/sign-up'));
  const seen = [progress(signUp)];
  await act(async () => field(signUp, 'TextField', 'Email').props.onChangeText('alex@example.com'));
  await act(async () => button(signUp, 'Next').props.onPress());
  seen.push(progress(signUp));
  await act(async () => signUp.unmount());
  const verify = await render(h.screen('(auth)/verify'));
  seen.push(progress(verify));
  await act(async () => verify.unmount());
  assert.deepEqual(
    seen.map(({ now, max }) => [now, max]),
    [
      [1, 3],
      [2, 3],
      [3, 3],
    ],
  );
  assert.equal(seen[2].label, 'Account setup, step 3 of 3');
});

test('profile setup counts 1 to N of N from the name step, never going backwards', async () => {
  const h = harness();
  const seen = [];
  for (const route of SETUP_ROUTES) {
    const tree = await render(h.screen(`profile-setup/${route}`));
    seen.push(progress(tree));
    await act(async () => tree.unmount());
  }
  const total = SETUP_ROUTES.length;
  assert.deepEqual(
    seen.map(({ now, max }) => [now, max]),
    SETUP_ROUTES.map((_, index) => [index + 1, total]),
  );
  assert.equal(seen[0].label, `Profile setup, step 1 of ${total}`);
});

test('the prompts step comes after the intro, recommends prompts and can be skipped', async () => {
  const h = harness();
  const about = await render(h.screen('profile-setup/about'));
  h.draft.intro = 'Film cameras.';
  await act(async () => about.update(React.createElement(h.screen('profile-setup/about'))));
  await act(async () => button(about, 'Next').props.onPress());
  assert.deepEqual(h.calls.push, ['/profile-setup/prompts']);
  await act(async () => about.unmount());

  const tree = await render(h.screen('profile-setup/prompts'));
  const skip = button(tree, 'Skip for now');
  assert.equal(skip.props.disabled, false, 'no prompts is fine');
  assert.equal(tree.root.findByType('InfoNote').props.title, 'Recommended');
  assert.equal(tree.root.findByType('PromptEditor').props.flow, 'profile-setup');
  await act(async () => skip.props.onPress());
  assert.deepEqual(h.calls.push, ['/profile-setup/prompts', '/profile-setup/interests']);

  h.draft.prompts = [{ prompt: 'ask-me-about', answer: 'Film cameras.' }];
  await act(async () => tree.update(React.createElement(h.screen('profile-setup/prompts'))));
  assert.equal(button(tree, 'Skip for now'), undefined);
  assert.equal(button(tree, 'Next').props.disabled, false);
  assert.equal(tree.root.findAllByType('InfoNote').length, 0, 'the recommendation goes once a prompt is added');
  await act(async () => tree.unmount());
});

test('interests lead to the one photo step, which leads to live preferences', async () => {
  const h = harness();
  h.draft.interests = ['Art', 'Coffee', 'Books'];
  const interests = await render(h.screen('profile-setup/interests'));
  await act(async () => button(interests, 'Next').props.onPress());
  await act(async () => interests.unmount());
  h.draft.photos = ['file:///1.jpg', 'file:///2.jpg', 'file:///3.jpg'];
  const photos = await render(h.screen('profile-setup/photos'));
  await act(async () => button(photos, 'Next').props.onPress());
  assert.deepEqual(h.calls.push, ['/profile-setup/photos', '/profile-setup/live-preferences']);
  assert.equal(fs.existsSync(path.join(root, 'src/app/profile-setup/photo.tsx')), false, 'no separate profile picture step');
  await act(async () => photos.unmount());
});

test('Finish needs 3 photos, the first being the main one, and no prompts', async () => {
  const h = harness();
  Object.assign(h.draft, { firstName: 'Alex', gender: 'woman', intro: 'Hi.', interests: ['Art', 'Coffee', 'Books'] });
  h.draft.photos = ['file:///1.jpg', 'file:///2.jpg'];
  const tree = await render(h.screen('profile-setup/live-preferences'));
  assert.equal(button(tree, 'Finish').props.disabled, true, '2 photos are one short');
  h.draft.photos = ['file:///1.jpg', 'file:///2.jpg', 'file:///3.jpg'];
  await act(async () => tree.update(React.createElement(h.screen('profile-setup/live-preferences'))));
  assert.equal(button(tree, 'Finish').props.disabled, false, '3 photos and no prompts can finish');
  await act(async () => tree.unmount());
});

test('profile setup text fields wait for a tap and keep Next above the keyboard on Android', async () => {
  const h = harness();
  h.platform('android');
  for (const route of SETUP_ROUTES) {
    const tree = await render(h.screen(`profile-setup/${route}`));
    for (const input of tree.root.findAllByType('TextField')) assert.equal(input.props.autoFocus, undefined, route);
    assert.ok(tree.root.findByType('KeyboardAvoidingView').props.behavior, `${route} avoids the keyboard`);
    const next = (x) => ['Next', 'Finish', 'Skip for now'].includes(x.props.label);
    assert.equal(tree.root.findByType('ScrollView').findAllByType('Button').filter(next).length, 0, `${route} pins Next`);
    assert.equal(tree.root.findByType('KeyboardAvoidingView').findAllByType('Button').filter(next).length, 1, route);
    await act(async () => tree.unmount());
  }
});

test('a server rejection is a note under the password, not a password-rule error', async () => {
  const h = harness();
  h.failSignUp('That email domain is not allowed.');
  const tree = await render(h.screen('(auth)/sign-up'));
  await act(async () => field(tree, 'TextField', 'Email').props.onChangeText('x@throwaway.example'));
  await act(async () => button(tree, 'Next').props.onPress());
  await act(async () => field(tree, 'PasswordField', 'Password').props.onChangeText('valid-password'));
  await act(async () => button(tree, 'Next').props.onPress());
  const password = field(tree, 'PasswordField', 'Password');
  assert.equal(password.props.error, null);
  assert.equal(password.props.note.props.children, 'That email domain is not allowed.');
  assert.equal(h.calls.push.length, 0);
  await act(async () => tree.root.findByType('IconButton').props.onPress());
  await act(async () => button(tree, 'Next').props.onPress());
  assert.equal(field(tree, 'PasswordField', 'Password').props.note, undefined);
  await act(async () => tree.unmount());
});

test('an email with a confirmed account offers Sign in with the email filled in, not the code screen', async () => {
  const h = harness();
  h.signUpResult('account-exists');
  const tree = await render(h.screen('(auth)/sign-up'));
  await act(async () => field(tree, 'TextField', 'Email').props.onChangeText(' alex@example.com '));
  await act(async () => button(tree, 'Next').props.onPress());
  await act(async () => field(tree, 'PasswordField', 'Password').props.onChangeText('valid-password'));
  await act(async () => button(tree, 'Next').props.onPress());
  assert.deepEqual(h.calls.signUp, [['alex@example.com', 'valid-password']]);
  assert.equal(h.calls.push.length, 0, 'no code screen');
  const note = await render(() => field(tree, 'PasswordField', 'Password').props.note);
  assert.equal(note.root.findByType('InfoNote').props.children, 'You already have an account with this email.');
  await act(async () => button(note, 'Sign in').props.onPress());
  await act(async () => note.unmount());
  assert.deepEqual(h.calls.replace, [{ pathname: '/sign-in', params: { email: 'alex@example.com' } }]);
  // Going back to fix the email clears the message.
  await act(async () => tree.root.findByType('IconButton').props.onPress());
  await act(async () => button(tree, 'Next').props.onPress());
  assert.equal(field(tree, 'PasswordField', 'Password').props.note, undefined);
  await act(async () => tree.unmount());
});

test('sign in fills in the email passed from sign-up', async () => {
  const h = harness({ email: 'alex@example.com' });
  const tree = await render(h.screen('(auth)/sign-in'));
  assert.equal(field(tree, 'TextField', 'Email').props.value, 'alex@example.com');
  assert.equal(field(tree, 'PasswordField', 'Password').props.autoFocus, undefined);
  await act(async () => tree.unmount());
});

test('api.signUp tells a confirmed account apart from a new or unconfirmed one', async () => {
  const h = harness();
  const api = h.load(path.join(root, 'src/data/api.ts'));
  const user = (identities) => ({ id: 'u1', identities });
  const cases = [
    // New email, or an unconfirmed account that Supabase sent a fresh code to.
    [{ data: { user: user([{ id: 'i1' }]), session: null }, error: null }, 'code-sent'],
    // A confirmed account: Supabase sends nothing and hides its identities.
    [{ data: { user: user([]), session: null }, error: null }, 'account-exists'],
    // With "Confirm email" off, an existing account is an error instead.
    [{ data: { user: null, session: null }, error: { code: 'user_already_exists', message: 'User already registered' } }, 'account-exists'],
    // A code went out less than a minute ago and still works.
    [{ data: { user: null, session: null }, error: { code: 'over_email_send_rate_limit', message: 'rate limit' } }, 'code-sent'],
    [{ data: { user: user([{ id: 'i1' }]), session: { access_token: 't' } }, error: null }, 'signed-in'],
  ];
  for (const [answer, expected] of cases) {
    h.supabaseSignUp(answer);
    assert.equal(await api.signUp('alex@example.com', 'valid-password'), expected, JSON.stringify(answer));
  }
});

const flatten = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style ?? {});

test('a single-line field keeps one fixed size and text position from empty to typed to focused', async () => {
  const h = harness();
  const { TextField } = h.load(path.join(root, 'src/components/ui/text-field.tsx'));
  const shapes = [];
  for (const [value, accessory] of [
    ['', null],
    ['a', null],
    ['a-very-long-address-that-scrolls-inside-the-box@example.com', null],
    ['secret', 'Eye'],
  ]) {
    const tree = await render(() => React.createElement(TextField, { label: 'Email', value, accessory }));
    const shape = () => {
      const style = flatten(tree.root.findByType('TextInput').props.style);
      assert.equal(style.height, tokens.layout.controlHeight, 'fixed height');
      assert.equal(style.minHeight, undefined, 'never grows with its text');
      assert.equal(style.lineHeight, undefined, 'no line height to clip glyphs');
      assert.equal(style.paddingVertical, 0);
      return [style.paddingLeft + style.borderWidth, style.paddingRight + style.borderWidth];
    };
    const resting = shape();
    await act(async () => tree.root.findByType('TextInput').props.onFocus({}));
    assert.deepEqual(shape(), resting, 'focus border does not move the text');
    assert.equal(tree.root.findByType('TextInput').props.multiline, undefined, 'stays on one line');
    if (!accessory) shapes.push(resting);
    await act(async () => tree.unmount());
  }
  assert.ok(shapes.every((x) => x[0] === shapes[0][0] && x[1] === shapes[0][1]), 'same box at every length');
});

test('show/hide password only changes the masking, keeps the field mounted and the cursor at the end', async () => {
  const h = harness();
  const { PasswordField } = h.load(path.join(root, 'src/components/ui/password-field.tsx'));
  let mounts = 0;
  const typed = [];
  const ref = (node) => {
    if (node) mounts++;
  };
  const props = { ref, label: 'Password', value: 'secret12', onChangeText: (t) => typed.push(t) };
  const tree = await render(() => React.createElement(PasswordField, props), { createNodeMock: () => ({}) });
  const input = () => tree.root.findByType('TextField');
  assert.equal(input().props.secureTextEntry, true);
  assert.equal(input().props.selection, undefined);
  assert.equal(input().props.autoCorrect, false);
  assert.equal(input().props.spellCheck, false);
  const toggle = () => input().props.accessory.props.onPress();
  await act(async () => toggle());
  assert.equal(input().props.secureTextEntry, false);
  assert.deepEqual(input().props.selection, { start: 8, end: 8 });
  assert.equal(input().props.accessory.props.accessibilityLabel, 'Hide password');
  // The next cursor move or keystroke is the user's again.
  await act(async () => input().props.onSelectionChange({ nativeEvent: { selection: { start: 8, end: 8 } } }));
  assert.equal(input().props.selection, undefined);
  await act(async () => toggle());
  assert.equal(input().props.secureTextEntry, true);
  await act(async () => input().props.onChangeText('secret123'));
  assert.equal(input().props.selection, undefined);
  assert.deepEqual(typed, ['secret123']);
  assert.equal(mounts, 1, 'never remounted');
  await act(async () => tree.unmount());
});
