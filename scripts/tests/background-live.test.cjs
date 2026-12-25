/* global __dirname */

// Staying live in the background, without a phone: when the app checks in with the server, the
// check-in loop, what the phone is asked for (positions and the Android notice), and how the store
// starts and stops the live session's tracking and notifications. The phone itself (background
// location, the notice on screen, the Live Activity) is stubbed here and checked on real phones
// with the owner's device test.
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

test('a check-in is due every minute, well inside the server 5 minutes', () => {
  assert.equal(policy.CHECK_IN_EVERY_MS, 60_000);
  assert.ok(policy.CHECK_IN_EVERY_MS * 4 < 5 * 60_000);
  assert.equal(policy.checkInDue(null, 0), true, 'the first one is due at once');
  assert.equal(policy.checkInDue(0, 59_999), false);
  assert.equal(policy.checkInDue(0, 60_000), true);
});

// ---------------------------------------------------------------- the check-in loop

function loopHarness(answer = () => ({ live: true, expiresAt: 9e12, moved: false, tooFast: false })) {
  let clock = 0;
  const sent = []; // { at, position } for every check-in
  const heard = []; // when the server accepted a check-in
  const ended = [];
  const { createCheckInLoop } = loadTypeScript('src/live/check-in-loop.ts', { '@/lib/live-check-in': policy });
  const loop = createCheckInLoop({
    checkIn: async (position) => {
      sent.push({ at: clock, position });
      return answer(position);
    },
    onCheckedIn: () => heard.push(clock),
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
  // Time passes with the timers stopped, as on Android with Yap in the background: only a
  // position delivered every half minute runs any of the loop's code.
  const advanceByPositions = async (ms, position) => {
    for (let passed = 0; passed < ms; passed += 30_000) {
      clock += 30_000;
      loop.onPosition(position);
      await flush();
    }
  };
  return { loop, sent, heard, ended, advance, advanceByPositions };
}

test('the loop checks in at once, then once a minute with the latest position', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { loop, sent, heard, advance } = loopHarness();

  await loop.start(here);
  assert.deepEqual(sent, [{ at: 0, position: here }], 'checks in straight away with the position at going live');

  await advance(30_000);
  loop.onPosition(north(200));
  await flush();
  assert.equal(sent.length, 1, 'a new position waits for the minute to be up');

  await advance(30_000);
  assert.deepEqual(sent.at(-1), { at: 60_000, position: north(200) }, 'the next check-in carries the latest position');

  await advance(120_000);
  assert.deepEqual(sent.map((checkIn) => checkIn.at), [0, 60_000, 120_000, 180_000]);
  assert.deepEqual(heard, [0, 60_000, 120_000, 180_000], 'every check-in the server accepted is reported');
  loop.stop();
});

test('with the timers stopped, the positions the phone delivers keep the check-ins going', async (t) => {
  // Android stops an app's timers in the background, and a phone lying still has not moved.
  // The server ends a session after 5 minutes without a check-in, so the gaps must stay far below that.
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { loop, sent, advanceByPositions } = loopHarness();

  await loop.start(here);
  await advanceByPositions(10 * 60_000, here);
  const times = sent.map((checkIn) => checkIn.at);
  const gaps = times.slice(1).map((at, index) => at - times[index]);
  assert.ok(times.at(-1) >= 9 * 60_000, 'still checking in after 10 minutes');
  assert.ok(Math.max(...gaps) <= 60_000, `a check-in every minute (longest gap ${Math.max(...gaps) / 1000} s)`);
  loop.stop();
});

test('with the timers stopped, a position delivered after the end still takes the phone offline', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let live = true;
  const { loop, ended, advanceByPositions } = loopHarness(() => (live ? { live: true, expiresAt: 1, moved: false, tooFast: false } : { live: false }));

  await loop.start(here);
  await advanceByPositions(2 * 60_000, here);
  assert.equal(ended.length, 0);
  live = false; // the time ran out on the server
  await advanceByPositions(60_000, here);
  assert.equal(ended.length, 1, 'ended within a minute, without any timer');
});

test('the loop stops and reports once when the server says the session is over', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let live = true;
  const { loop, sent, heard, ended, advance } = loopHarness(() => (live ? { live: true, expiresAt: 1, moved: false, tooFast: false } : { live: false }));

  await loop.start(here);
  live = false;
  await advance(60_000);
  assert.equal(ended.length, 1);
  assert.deepEqual(heard, [0], 'the end is not reported as a check-in');
  await advance(5 * 60_000);
  loop.onPosition(north(1000));
  await flush();
  assert.equal(sent.length, 2, 'nothing is sent after the end');
});

test('a move the server finds too fast keeps checking in, and a failed check-in waits for the next minute', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let fail = false;
  const { loop, sent, heard, ended, advance } = loopHarness(() => {
    if (fail) throw new Error('offline');
    return { live: true, expiresAt: 1, moved: false, tooFast: true };
  });

  await loop.start(here);
  await advance(60_000);
  assert.equal(sent.length, 2, 'too fast is not the end: the next check-in still goes');
  assert.equal(ended.length, 0);

  fail = true;
  await advance(60_000);
  assert.equal(sent.length, 3);
  assert.equal(heard.length, 2, 'a check-in that did not reach the server is not reported');
  await advance(15_000);
  assert.equal(sent.length, 3, 'no immediate retry while offline');
  await advance(45_000);
  assert.equal(sent.length, 4, 'the next minute tries again');
  loop.stop();
});

test('check-ins never overlap, however slow the server is', async (t) => {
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
    onCheckedIn() {},
    onEnded() {},
    now: () => clock,
  });
  const started = loop.start(here);
  await flush();
  // The first check-in is still on its way 2 minutes later, with new positions coming in.
  clock = 120_000;
  loop.onPosition(north(300));
  mock.timers.tick(15_000);
  loop.onPosition(north(600));
  await flush();
  assert.deepEqual(sent, [here], 'nothing more is sent while one is on its way');
  release();
  await started;
  loop.onPosition(north(600));
  await flush();
  assert.equal(most, 1);
  assert.deepEqual(sent, [here, north(600)], 'the next one carries the latest position');
  release();
  loop.stop();
});

// ---------------------------------------------------------------- the phone's position and the Android notice

function locationHarness({ os }) {
  const clock = loadTypeScript('src/lib/server-clock.ts');
  const started = [];
  let task = null;
  const liveLocation = loadTypeScript('src/live/live-location.ts', {
    'expo-location': {
      Accuracy: { Balanced: 3 },
      ActivityType: { Fitness: 3 },
      isBackgroundLocationAvailableAsync: async () => true,
      startLocationUpdatesAsync: async (name, options) => { started.push({ name, options }); },
      hasStartedLocationUpdatesAsync: async () => false,
      stopLocationUpdatesAsync: async () => {},
    },
    'expo-task-manager': { defineTask: (name, run) => { task = { name, run }; } },
    'react-native': { Platform: { OS: os } },
    '@/lib/format-time': loadTypeScript('src/lib/format-time.ts', { './server-clock': clock }),
    '@/lib/live-check-in': policy,
    '@/lib/server-clock': clock,
    '@/live/expo-go': { inExpoGo: false },
    '@/theme/tokens': { palette: { light: { live: '#DC2626' } } },
  });
  return { clock, liveLocation, started, deliver: (locations) => task.run({ data: { locations } }) };
}

test('the Android notice says "You\'re live on Yap" and the real end time on the phone clock', async () => {
  const { clock, liveLocation, started } = locationHarness({ os: 'android' });
  // The phone's clock is 2 minutes behind the server's, and the session ends at 3:45 PM on the phone.
  clock.syncServerClock(1_000_000 + 120_000, 1_000_000, 1_000_000);
  const expiresAt = new Date(2026, 11, 25, 15, 45).getTime() + 120_000;

  assert.equal(await liveLocation.startLiveLocation(expiresAt, () => {}), 'background');
  const notice = started[0].options.foregroundService;
  assert.equal(notice.notificationTitle, "You're live on Yap");
  // "3:45 PM" where the phone shows 12-hour times, "15:45" where it shows 24-hour ones.
  assert.match(notice.notificationBody, /^Visible nearby until (3:45\sPM|15:45)\. Tap to open Yap\.$/u);
  assert.equal(liveLocation.liveNoticeText(expiresAt), notice.notificationBody);
});

test('Android is asked for a position at least every minute, moved or not, and each one reaches the receiver', async () => {
  // Android stops timers in the background, so positions are what the check-ins run on there.
  const { liveLocation, started, deliver } = locationHarness({ os: 'android' });
  const received = [];
  await liveLocation.startLiveLocation(9e12, (position) => received.push(position));
  const { distanceInterval, timeInterval } = started[0].options;
  assert.equal(distanceInterval, 0, 'a phone lying still gets positions too');
  assert.ok(timeInterval <= 60_000, `at least one a minute (asked for one every ${timeInterval / 1000} s)`);

  await deliver([
    { coords: { latitude: 1, longitude: 2, accuracy: 30 } },
    { coords: { latitude: here.latitude, longitude: here.longitude, accuracy: here.accuracy } },
  ]);
  assert.deepEqual(received, [here], 'the latest position of a delivery');
});

// ---------------------------------------------------------------- the store

function storeHarness({ startMode = 'background', restoredLive = null } = {}) {
  const constants = loadTypeScript('src/data/constants.ts');
  const tracking = { starts: [], stops: 0, callbacks: null };
  const notices = { saidHi: [], ended: 0 };
  const listeners = { appState: null, incoming: null, auth: null };
  const server = { pending: null, pendingAsked: 0 }; // a say-hi waiting on the server
  const api = {
    onAccountRestricted() {},
    onAuthStateChange(listener) { listeners.auth = listener; },
    getSessionUser: async () => ({ id: 'alice', email: 'alice@example.com' }),
    fetchMyAccount: async () => ({ profile: { id: 'alice', firstName: 'Alice' }, restricted: false }),
    blockedList: async () => [],
    myStatus: async () => ({ live: restoredLive, chatId: null, outgoing: null }),
    pendingIncoming: async () => {
      server.pendingAsked += 1;
      return server.pending;
    },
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
  return { store, read, tracking, notices, listeners, server, toBackground };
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
  const stopsBefore = tracking.stops;
  await store.goOffline('done');
  assert.equal(tracking.stops, stopsBefore + 1);
  assert.equal(read().liveLocation, null);
  assert.equal(notices.ended, 0);
});

test('time running out in the background stops tracking and posts "Your live time is up"', async () => {
  const { store, read, tracking, notices, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  toBackground();
  const stopsBefore = tracking.stops;
  await store.goOffline('expired');
  assert.equal(tracking.stops, stopsBefore + 1);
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
  const stopsBefore = tracking.stops;
  tracking.callbacks.onEnded();
  assert.equal(read().availability, null);
  assert.equal(read().availabilityExpired, true);
  assert.equal(tracking.stops, stopsBefore + 1);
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

test('with Yap in the background, each check-in also finds a say-hi the connection missed', async () => {
  // Android stops the timers that keep the say-hi connection open, so a say-hi may never arrive
  // over it. The request waits on the server for 5 minutes and check-ins come every minute.
  const { store, read, tracking, notices, server, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();

  const askedOnScreen = server.pendingAsked;
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.equal(server.pendingAsked, askedOnScreen, 'on screen the connection is enough');

  toBackground();
  server.pending = { id: 'r1', expiresAt: 9e12 };
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.equal(read().incoming.id, 'r1');
  assert.deepEqual(notices.saidHi, ['Sam']);

  tracking.callbacks.onCheckedIn();
  await flush();
  assert.deepEqual(notices.saidHi, ['Sam'], 'the same say-hi is announced once');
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

test('a live notice left by a run that was closed while live is removed when Yap finds no live session', async () => {
  // Swiped away while live: the server ends the session 5 minutes later, but the iPhone Live
  // Activity (and an Android location task) outlive the app. Nothing here ever started tracking.
  const { store, read, tracking } = storeHarness({ restoredLive: null });
  await store.init();
  await flush();
  assert.equal(read().availability, null);
  assert.equal(tracking.starts.length, 0);
  assert.ok(tracking.stops >= 1, 'everything that shows "live" on the phone is stopped');
});

test('signing out removes a live notice even when this run never tracked a session', async () => {
  const { store, tracking, listeners } = storeHarness();
  await store.init();
  await flush();
  const stopsBefore = tracking.stops;
  listeners.auth(false);
  assert.equal(tracking.stops, stopsBefore + 1);
});

test('a live session picked up after a restart is tracked again, without a position yet', async () => {
  const { store, read, tracking } = storeHarness({ restoredLive: { note: '', startedAt: 1000, expiresAt: 1000 + 30 * 60000 } });
  await store.init();
  await flush();
  assert.notEqual(read().availability, null);
  assert.equal(tracking.starts.length, 1);
  assert.equal(tracking.starts[0].position, null);
});
