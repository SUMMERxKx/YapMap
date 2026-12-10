/* global __dirname */

// Run the real storage module with an in-memory AsyncStorage adapter. No native runtime needed.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const root = resolve(__dirname, '..');

function loadTypeScript(path, imports = {}) {
  // All module paths come from the fixed test cases below.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const source = readFileSync(resolve(root, path), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const module = { exports: {} };
  const requireImport = (name) => {
    if (!(name in imports)) throw new Error(`Unexpected import: ${name}`);
    return imports[name];
  };
  new Function('require', 'module', 'exports', outputText)(requireImport, module, module.exports);
  return module.exports;
}

const constants = loadTypeScript('src/data/constants.ts');

function storageHarness() {
  const data = new Map();
  const storage = {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
  };
  const reload = () => loadTypeScript('src/state/saved-prefs.ts', {
    '@react-native-async-storage/async-storage': storage,
    '@/data/constants': constants,
  });
  return { data, storage, reload, prefs: reload() };
}

test('new accounts and existing installs without live preferences keep the previous defaults', async () => {
  const { data, prefs } = storageHarness();
  assert.deepEqual((await prefs.loadPrefs('new')).livePreferences, { minutes: 60, note: '' });
  data.set('yap.prefs.existing', JSON.stringify({ safetyTipViews: 3, eventRadiusKm: 25 }));
  assert.deepEqual(await prefs.loadPrefs('existing'), {
    safetyTipViews: 3, eventRadiusKm: 25, livePreferences: { minutes: 60, note: '' },
  });
});

test('live preferences survive a module reload, remain per account, and are removed on deletion', async () => {
  const { prefs, reload } = storageHarness();
  const saved = { safetyTipViews: 2, eventRadiusKm: 15, livePreferences: { minutes: 120, note: 'Coffee by the library' } };
  await prefs.savePrefs('alice', saved);
  const restarted = reload();
  assert.deepEqual(await restarted.loadPrefs('alice'), saved);
  assert.deepEqual((await restarted.loadPrefs('bob')).livePreferences, { minutes: 60, note: '' });
  restarted.forgetPrefs('alice');
  assert.deepEqual((await restarted.loadPrefs('alice')).livePreferences, { minutes: 60, note: '' });
});

test('unsupported stored values and unreadable storage fall back safely', async () => {
  const { data, storage, prefs } = storageHarness();
  data.set('yap.prefs.invalid', JSON.stringify({ livePreferences: { minutes: 10, note: false } }));
  assert.deepEqual((await prefs.loadPrefs('invalid')).livePreferences, { minutes: 60, note: '' });
  data.set('yap.prefs.invalid', '{invalid JSON');
  assert.deepEqual((await prefs.loadPrefs('invalid')).livePreferences, { minutes: 60, note: '' });
  data.set('yap.prefs.long', JSON.stringify({ livePreferences: { minutes: 30, note: 'x'.repeat(100) } }));
  assert.equal((await prefs.loadPrefs('long')).livePreferences.note.length, constants.LIMITS.note);
  storage.getItem = async () => { throw new Error('Storage unavailable'); };
  assert.deepEqual((await prefs.loadPrefs('alice')).livePreferences, { minutes: 60, note: '' });
});

test('a failed write rejects so the preferences screen can keep the form open for retry', async () => {
  const { storage, prefs } = storageHarness();
  storage.setItem = async () => { throw new Error('Storage full'); };
  await assert.rejects(prefs.savePrefs('alice', {
    safetyTipViews: 0, eventRadiusKm: 10, livePreferences: { minutes: 30, note: 'Hi' },
  }), /Storage full/);
});

function storeHarness() {
  const storage = storageHarness();
  const calls = [];
  const noteCalls = [];
  const api = {
    signInWithPassword: async () => 'signed-in',
    getSessionUser: async () => ({ id: 'alice', email: 'alice@example.com' }),
    fetchMyAccount: async () => ({ profile: null, restricted: false }),
    goGreen: async (args) => {
      calls.push(args);
      return { startedAt: 1000, expiresAt: 1000 + args.minutes * 60000 };
    },
    updateNote: async (note) => {
      noteCalls.push(note);
      if (/blocked/i.test(note)) throw new Error('That note includes words Yap does not allow.');
    },
  };
  const store = loadTypeScript('src/state/store.ts', {
    'expo-image': {},
    'expo-network': {},
    'react-native': {},
    react: { useSyncExternalStore: (_subscribe, snapshot) => snapshot() },
    '@/data/api': api,
    '@/data/constants': constants,
    '@/lib/clean-text': loadTypeScript('src/lib/clean-text.ts'),
    '@/lib/error-message': loadTypeScript('src/lib/error-message.ts'),
    '@/lib/format-person': loadTypeScript('src/lib/format-person.ts', { '@/data/constants': constants }),
    '@/state/saved-prefs': storage.prefs,
  });
  return { ...storage, store, calls, noteCalls, read: () => store.useStore((state) => state) };
}

test('saving preferences never starts a session; the next session uses them', async () => {
  const { store, read, calls, noteCalls, prefs } = storeHarness();
  await store.signInWithPassword('alice@example.com', 'password');
  assert.deepEqual(read().livePreferences, { minutes: 60, note: '' });
  await store.saveLivePreferences({ minutes: 30, note: '  Meet\nfor coffee  ' });
  assert.equal(read().availability, null);
  assert.equal(calls.length, 0);
  assert.deepEqual(noteCalls, []);
  assert.deepEqual((await prefs.loadPrefs('alice')).livePreferences, { minutes: 30, note: 'Meet for coffee' });
  const position = { latitude: 49.28, longitude: -123.12, accuracy: 5 };
  await store.goGreen({ ...read().livePreferences, ...position });
  assert.deepEqual(calls[0], { minutes: 30, note: 'Meet for coffee', ...position });
});

test('saving while live sends the new note to the active session but keeps its duration', async () => {
  const { store, read, calls, noteCalls, prefs } = storeHarness();
  await store.signInWithPassword('alice@example.com', 'password');
  const position = { latitude: 49.28, longitude: -123.12, accuracy: 5 };
  await store.goGreen({ minutes: 60, note: 'Library', ...position });
  const before = read().availability;
  await store.saveLivePreferences({ minutes: 30, note: '  Meet\nfor coffee  ' });
  assert.deepEqual(noteCalls, ['Meet for coffee']);
  assert.equal(calls.length, 1);
  assert.deepEqual(read().availability, { ...before, note: 'Meet for coffee' });
  assert.deepEqual((await prefs.loadPrefs('alice')).livePreferences, { minutes: 30, note: 'Meet for coffee' });
  await store.saveLivePreferences({ minutes: 120, note: 'Meet for coffee' });
  assert.deepEqual(noteCalls, ['Meet for coffee']);
});

test('a note the server refuses while live is not saved and the active note stays', async () => {
  const { store, read, noteCalls, prefs } = storeHarness();
  await store.signInWithPassword('alice@example.com', 'password');
  await store.goGreen({ minutes: 60, note: 'Library', latitude: 49.28, longitude: -123.12, accuracy: 5 });
  await assert.rejects(store.saveLivePreferences({ minutes: 30, note: 'blocked word' }), /does not allow/);
  assert.deepEqual(noteCalls, ['blocked word']);
  assert.equal(read().availability.note, 'Library');
  assert.deepEqual(read().livePreferences, { minutes: 60, note: '' });
  assert.deepEqual((await prefs.loadPrefs('alice')).livePreferences, { minutes: 60, note: '' });
});

test('failed preference saves keep the previous values in the app and on disk', async () => {
  const { store, read, storage, prefs } = storeHarness();
  await store.signInWithPassword('alice@example.com', 'password');
  await store.saveLivePreferences({ minutes: 120, note: 'Library' });
  storage.setItem = async () => { throw new Error('Storage full'); };
  await assert.rejects(store.saveLivePreferences({ minutes: 30, note: 'Cafe' }), /Storage full/);
  assert.deepEqual(read().livePreferences, { minutes: 120, note: 'Library' });
  assert.deepEqual((await prefs.loadPrefs('alice')).livePreferences, read().livePreferences);
});
