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
  const draft = { firstName: '', lastName: '', gender: null, showGender: true, intro: '', interests: [], photoUri: null, photos: [] };
  let signUpError = null;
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
        return true;
      },
      confirmSignUp: async (...args) => calls.confirm.push(args),
      signInWithPassword: async (...args) => {
        calls.signIn.push(args);
        return 'unconfirmed';
      },
    },
    '@/data/api': { requestPasswordReset: async (...args) => calls.reset.push(args), resendSignUpCode: async () => {} },
    '@/components/mascot/mascot': { Mascot: 'Mascot' },
    '@/components/ui/glass-backdrop': { GlassBackdrop: 'GlassBackdrop' },
    'expo-image-picker': {},
    '@/components/profile/avatar': { Avatar: 'Avatar' },
    '@/components/profile/photo-grid': { PhotoGrid: 'PhotoGrid' },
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
const SETUP_ROUTES = ['name', 'gender', 'about', 'interests', 'photo', 'photos'];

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
  assert.equal(displayName({ firstName: 'Alex', lastName: 'Morgan' }), 'Alex M.');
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

test('profile setup text fields wait for a tap and keep Next above the keyboard on Android', async () => {
  const h = harness();
  h.platform('android');
  for (const route of SETUP_ROUTES) {
    const tree = await render(h.screen(`profile-setup/${route}`));
    for (const input of tree.root.findAllByType('TextField')) assert.equal(input.props.autoFocus, undefined, route);
    assert.ok(tree.root.findByType('KeyboardAvoidingView').props.behavior, `${route} avoids the keyboard`);
    const next = (x) => x.props.label === 'Next' || x.props.label === 'Finish';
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
