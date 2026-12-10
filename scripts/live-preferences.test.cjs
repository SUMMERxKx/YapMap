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
const liveDuration = loadTypeScript('src/lib/live-duration.ts', { '@/data/constants': constants });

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
    '@/lib/live-duration': liveDuration,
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

test('live durations run from 15 minutes to 12 hours in 5-minute steps', () => {
  const { clampLiveMinutes, isLiveMinutes } = liveDuration;
  assert.deepEqual(constants.LIVE_MINUTES, { min: 15, max: 720, step: 5, default: 60 });
  for (const minutes of [15, 30, 45, 60, 95, 120, 715, 720]) assert.equal(isLiveMinutes(minutes), true, `${minutes}`);
  for (const minutes of [10, 14, 721, 780, 0, -60, 62, 60.5, NaN, Infinity, '60', null, undefined]) {
    assert.equal(isLiveMinutes(minutes), false, String(minutes));
  }
  assert.equal(clampLiveMinutes(0), 15);
  assert.equal(clampLiveMinutes(14), 15);
  assert.equal(clampLiveMinutes(62), 60);
  assert.equal(clampLiveMinutes(63), 65);
  assert.equal(clampLiveMinutes(690 + 60), 720);
  assert.equal(clampLiveMinutes(10000), 720);
  assert.equal(clampLiveMinutes(NaN), 60);
});

test('a live duration reads as hours and minutes', () => {
  const { formatLiveDuration, speakLiveDuration } = liveDuration;
  assert.equal(formatLiveDuration(15), '15 min');
  assert.equal(formatLiveDuration(60), '1 h');
  assert.equal(formatLiveDuration(95), '1 h 35 min');
  assert.equal(formatLiveDuration(720), '12 h');
  assert.equal(speakLiveDuration(45), '45 minutes');
  assert.equal(speakLiveDuration(60), '1 hour');
  assert.equal(speakLiveDuration(125), '2 hours 5 minutes');
});

test('saved 30, 60 and 120 minute preferences keep working, and any in-range length is kept', async () => {
  const { data, prefs } = storageHarness();
  for (const minutes of [30, 60, 120, 15, 95, 720]) {
    data.set('yap.prefs.saved', JSON.stringify({ livePreferences: { minutes, note: '' } }));
    assert.equal((await prefs.loadPrefs('saved')).livePreferences.minutes, minutes);
  }
  for (const minutes of [721, 14, 62]) {
    data.set('yap.prefs.saved', JSON.stringify({ livePreferences: { minutes, note: '' } }));
    assert.equal((await prefs.loadPrefs('saved')).livePreferences.minutes, 60);
  }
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
    '@/lib/live-duration': liveDuration,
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
  await store.saveLivePreferences({ minutes: 285, note: '' });
  await store.goGreen({ ...read().livePreferences, ...position });
  assert.equal(calls[1].minutes, 285);
  assert.equal(read().availability.expiresAt - read().availability.startedAt, 285 * 60000);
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
