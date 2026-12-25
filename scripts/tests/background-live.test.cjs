/* global __dirname */

// Staying live in the background, without a phone: when the app checks in with the server, the
// check-in loop, and how the store starts and stops the live session's tracking and notifications.
// The phone side (background location, the Android notice, the Live Activity) is stubbed here and
// checked on real phones with the owner's device test.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { mock, test } = require('node:test');
const ts = require('typescript');

const root = resolve(__dirname, '../..');

function loadTypeScript(path, imports = {}) {
  // All module paths come from the fixed list in this file.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const source = readFileSync(resolve(root, path), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const module = { exports: {} };
  const requireImport = (name) => {
    if (!(name in imports)) throw new Error(`Unexpected import in ${path}: ${name}`);
    return imports[name];
  };
  new Function('require', 'module', 'exports', outputText)(requireImport, module, module.exports);
  return module.exports;
}

const policy = loadTypeScript('src/lib/live-check-in.ts');
const here = { latitude: 50.6745, longitude: -120.3273, accuracy: 10 }; // Kamloops
// Moving north by `meters`: a degree of latitude is about 111,195 m on the app's earth.
const north = (meters) => ({ ...here, latitude: here.latitude + meters / 111195 });
const flush = () => new Promise((done) => setImmediate(done));

// ---------------------------------------------------------------- when to check in

test('distances between positions are measured in metres', () => {
  assert.equal(policy.metersBetween(here, here), 0);
  assert.ok(Math.abs(policy.metersBetween(here, north(1000)) - 1000) < 1);
});

test('a move of 100 m or more checks in early, but not within 20 seconds of the last check-in', () => {
  const last = { at: 0, position: here };
  assert.equal(policy.movedEnoughToCheckIn(null, here, 0), true, 'the first position always checks in');
  assert.equal(policy.movedEnoughToCheckIn(last, north(150), 25_000), true);
  assert.equal(policy.movedEnoughToCheckIn(last, north(60), 25_000), false, 'GPS wobble waits for the regular check-in');
  assert.equal(policy.movedEnoughToCheckIn(last, north(500), 10_000), false, 'the server would ignore it this soon');
  assert.equal(policy.movedEnoughToCheckIn({ at: 0, position: null }, here, 25_000), true, 'a position after none is news');
});

test('the regular check-in is due every minute, well inside the server 5 minutes', () => {
  assert.equal(policy.CHECK_IN_EVERY_MS, 60_000);
  assert.ok(policy.CHECK_IN_EVERY_MS * 4 < 5 * 60_000);
  assert.equal(policy.checkInDue(null, 0), true);
  assert.equal(policy.checkInDue({ at: 0, position: here }, 59_999), false);
  assert.equal(policy.checkInDue({ at: 0, position: here }, 60_000), true);
});

// ---------------------------------------------------------------- the check-in loop

function loopHarness(answer = () => ({ live: true, expiresAt: 9e12, moved: false, tooFast: false })) {
  let clock = 0;
  const sent = [];
  const ended = [];
  const { createCheckInLoop } = loadTypeScript('src/live/check-in-loop.ts', { '@/lib/live-check-in': policy });
  const loop = createCheckInLoop({
    checkIn: async (position) => {
      sent.push(position);
      return answer(position);
    },
    onEnded: () => ended.push(clock),
    now: () => clock,
  });
  // Time passes in the loop's own 15-second ticks, letting each check-in finish.
  const advance = async (ms) => {
    for (let passed = 0; passed < ms; passed += 15_000) {
      clock += 15_000;
      mock.timers.tick(15_000);
      await flush();
    }
  };
  return { loop, sent, ended, advance };
}

test('the loop checks in at once, then every minute, and early after a real move', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { loop, sent, advance } = loopHarness();

  await loop.start(here);
  assert.deepEqual(sent, [here], 'checks in straight away with the position at going live');

  await advance(30_000);
  await flush();
  assert.equal(sent.length, 1, 'nothing more before the minute is up');

  loop.onPosition(north(40));
  await flush();
  assert.equal(sent.length, 1, 'a small move waits');

  loop.onPosition(north(200));
  await flush();
  assert.deepEqual(sent.at(-1), north(200), 'a real move checks in early');

  await advance(60_000);
  await flush();
  assert.equal(sent.length, 3, 'the regular check-in follows a minute after the last one');
  assert.deepEqual(sent.at(-1), north(200), 'with the latest position');
  loop.stop();
});

test('the loop stops and reports once when the server says the session is over', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let live = true;
  const { loop, sent, ended, advance } = loopHarness(() => (live ? { live: true, expiresAt: 1, moved: false, tooFast: false } : { live: false }));

  await loop.start(here);
  live = false;
  await advance(60_000);
  await flush();
  assert.equal(ended.length, 1);
  await advance(5 * 60_000);
  loop.onPosition(north(1000));
  await flush();
  assert.equal(sent.length, 2, 'nothing is sent after the end');
});

test('a move the server finds too fast keeps checking in, and a failed check-in waits for the next minute', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let fail = false;
  const { loop, sent, ended, advance } = loopHarness(() => {
    if (fail) throw new Error('offline');
    return { live: true, expiresAt: 1, moved: false, tooFast: true };
  });

  await loop.start(here);
  await advance(60_000);
  await flush();
  assert.equal(sent.length, 2, 'too fast is not the end: the next check-in still goes');
  assert.equal(ended.length, 0);

  fail = true;
  await advance(60_000);
  await flush();
  assert.equal(sent.length, 3);
  await advance(15_000);
  await flush();
  assert.equal(sent.length, 3, 'no immediate retry while offline');
  await advance(45_000);
  await flush();
  assert.equal(sent.length, 4, 'the next minute tries again');
  loop.stop();
});

test('check-ins never overlap: positions arriving meanwhile go in one follow-up', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let release;
  let inFlight = 0;
  let most = 0;
  const { createCheckInLoop } = loadTypeScript('src/live/check-in-loop.ts', { '@/lib/live-check-in': policy });
  let clock = 0;
  const sent = [];
  const loop = createCheckInLoop({
    checkIn: async (position) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      sent.push(position);
      await new Promise((done) => { release = done; });
      inFlight -= 1;
      return { live: true, expiresAt: 1, moved: false, tooFast: false };
    },
    onEnded() {},
    now: () => clock,
  });
  const started = loop.start(here);
  await flush();
  clock = 25_000;
  loop.onPosition(north(300));
  loop.onPosition(north(600));
  release();
  await flush();
  release();
  await started;
  assert.equal(most, 1);
  assert.deepEqual(sent, [here, north(600)]);
  loop.stop();
});

// ---------------------------------------------------------------- the notice text

test('the Android notice shows the real end time on the phone clock', () => {
  const clock = loadTypeScript('src/lib/server-clock.ts');
  // The phone is 2 minutes behind the server.
  clock.syncServerClock(1_000_000 + 120_000, 1_000_000, 1_000_000);
  assert.equal(clock.toPhoneTime(5_000_000), 5_000_000 - 120_000);
  const formatTime = loadTypeScript('src/lib/format-time.ts', { './server-clock': clock });
  const end = new Date(2026, 11, 25, 15, 45).getTime();
  const shown = formatTime.formatTimeOfDay(end);
  assert.match(shown, /(3:45|15:45)/);
});

// ---------------------------------------------------------------- the store

function storeHarness({ startMode = 'background', restoredLive = null } = {}) {
  const constants = loadTypeScript('src/data/constants.ts');
  const tracking = { starts: [], stops: 0, callbacks: null };
  const notices = { saidHi: [], ended: 0 };
  const listeners = { appState: null, incoming: null };
  const api = {
    onAccountRestricted() {},
    onAuthStateChange() {},
    getSessionUser: async () => ({ id: 'alice', email: 'alice@example.com' }),
    fetchMyAccount: async () => ({ profile: { id: 'alice', firstName: 'Alice' }, restricted: false }),
    blockedList: async () => [],
    myStatus: async () => ({ live: restoredLive, chatId: null, outgoing: null }),
    pendingIncoming: async () => null,
    subscribeIncoming: (_id, onRequest) => {
      listeners.incoming = onRequest;
      return () => {};
    },
    requestPerson: async () => ({ id: 'sam', firstName: 'Sam' }),
    goGreen: async (args) => ({ startedAt: 1000, expiresAt: 1000 + args.minutes * 60000 }),
    goOffline: async () => {},
    forgetSession() {},
  };
  const storage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
  const liveDuration = loadTypeScript('src/lib/live-duration.ts', { '@/data/constants': constants });
  const store = loadTypeScript('src/state/store.ts', {
    'expo-image': { Image: { clearMemoryCache: async () => {}, clearDiskCache: async () => {} } },
    'expo-network': { addNetworkStateListener() {} },
    'react-native': {
      Alert: { alert() {} },
      AppState: { addEventListener: (_event, listener) => { listeners.appState = listener; } },
    },
    react: { useSyncExternalStore: (_subscribe, snapshot) => snapshot() },
    '@/data/api': api,
    '@/data/constants': constants,
    '@/lib/clean-text': loadTypeScript('src/lib/clean-text.ts'),
    '@/lib/error-message': loadTypeScript('src/lib/error-message.ts'),
    '@/lib/format-person': loadTypeScript('src/lib/format-person.ts', { '@/data/constants': constants }),
    '@/lib/live-duration': liveDuration,
    '@/state/saved-prefs': loadTypeScript('src/state/saved-prefs.ts', {
      '@react-native-async-storage/async-storage': storage,
      '@/data/constants': constants,
      '@/lib/live-duration': liveDuration,
    }),
    '@/live/live-notifications': {
      notifySaidHi: async (name) => { notices.saidHi.push(name); },
      notifyLiveEnded: async () => { notices.ended += 1; },
    },
    '@/live/live-tracking': {
      startLiveTracking: async (session, position, callbacks) => {
        tracking.starts.push({ session, position });
        tracking.callbacks = callbacks;
        return startMode;
      },
      stopLiveTracking: async () => { tracking.stops += 1; },
    },
  });
  const read = () => store.useStore((state) => state);
  const toBackground = () => listeners.appState('background');
  return { store, read, tracking, notices, listeners, toBackground };
}

const position = { latitude: 50.6745, longitude: -120.3273, accuracy: 10 };

test('going live starts tracking from the position used to go live, and says how it stays live', async () => {
  const { store, read, tracking } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  assert.equal(tracking.starts.length, 1);
  assert.deepEqual(tracking.starts[0].position, position);
  assert.equal(tracking.starts[0].session.expiresAt, 1000 + 30 * 60000);
  assert.equal(read().liveLocation, 'background');
});

test('a phone that cannot stay live in the background is told to keep Yap open', async () => {
  const { store, read } = storeHarness({ startMode: 'foreground' });
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  assert.equal(read().liveLocation, 'foreground');
});

test('going offline stops tracking and sends no notification', async () => {
  const { store, read, tracking, notices } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  await store.goOffline('done');
  assert.equal(tracking.stops, 1);
  assert.equal(read().liveLocation, null);
  assert.equal(notices.ended, 0);
});

test('time running out in the background stops tracking and posts "Your live time is up"', async () => {
  const { store, read, tracking, notices, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  toBackground();
  await store.goOffline('expired');
  assert.equal(tracking.stops, 1);
  assert.equal(read().availability, null);
  assert.equal(read().availabilityExpired, true);
  assert.equal(notices.ended, 1);
});

test('time running out on screen shows the in-app note only', async () => {
  const { store, notices } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  await store.goOffline('expired');
  assert.equal(notices.ended, 0);
});

test('when the server ends the session, the app goes offline too', async () => {
  const { store, read, tracking, notices, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  toBackground();
  tracking.callbacks.onEnded();
  assert.equal(read().availability, null);
  assert.equal(read().availabilityExpired, true);
  assert.equal(tracking.stops, 1);
  assert.equal(notices.ended, 1);
});

test('an end reported for an earlier session never ends a newer one', async () => {
  const { store, read, tracking } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  const old = tracking.callbacks;
  await store.goOffline('done');
  await store.goGreen({ minutes: 45, note: '', ...position });
  await flush();
  old.onEnded();
  assert.notEqual(read().availability, null);
});

test('positions stopping and coming back show and clear the location note', async () => {
  const { store, read, tracking } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  tracking.callbacks.onLost();
  assert.equal(read().liveLocation, 'lost');
  tracking.callbacks.onPosition();
  assert.equal(read().liveLocation, 'background');
});

test('a say-hi while Yap is in the background raises a notification, and not while on screen', async () => {
  const { store, read, notices, listeners, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  toBackground();
  listeners.incoming({ id: 'r1', expiresAt: 9e12 });
  await flush();
  assert.equal(read().incoming.id, 'r1');
  assert.deepEqual(notices.saidHi, ['Sam']);

  await store.respondToIncoming(false);
  listeners.appState('active');
  await flush();
  listeners.incoming({ id: 'r2', expiresAt: 9e12 });
  await flush();
  assert.equal(read().incoming.id, 'r2');
  assert.deepEqual(notices.saidHi, ['Sam'], 'on screen the request screen is enough');
});

test('a live session picked up after a restart is tracked again, without a position yet', async () => {
  const { store, read, tracking } = storeHarness({ restoredLive: { note: '', startedAt: 1000, expiresAt: 1000 + 30 * 60000 } });
  await store.init();
  await flush();
  assert.notEqual(read().availability, null);
  assert.equal(tracking.starts.length, 1);
  assert.equal(tracking.starts[0].position, null);
});
