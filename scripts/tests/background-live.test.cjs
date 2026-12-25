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
  assert.equal(policy.checkInDue(600_000, 120_000), true, 'and at once when the clock has been set back');
});

// ---------------------------------------------------------------- the check-in loop

function loopHarness(answer = () => ({ live: true, expiresAt: 9e12, moved: false, tooFast: false }), endsAt = Infinity) {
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
    endsAt,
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
  const setClockBack = (ms) => {
    clock -= ms;
  };
  return { loop, sent, heard, ended, advance, advanceByPositions, setClockBack };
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

test('a check-in that never gets an answer does not hold up the next, and its late answer is ignored', async (t) => {
  // Android puts no time limit on a request, and stops the timers that could: a check-in sent
  // as the connection drops can stay unanswered for the rest of the session.
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const answers = []; // one per check-in, answered by hand
  const { loop, sent, heard, ended, advanceByPositions } = loopHarness(() => new Promise((answer) => answers.push(answer)));

  void loop.start(here);
  await advanceByPositions(5 * 60_000, north(300));
  assert.deepEqual(
    sent.map((checkIn) => checkIn.at),
    [0, 60_000, 120_000, 180_000, 240_000, 300_000],
    'a check-in still goes every minute',
  );
  assert.deepEqual(sent.at(-1).position, north(300), 'with the latest position');

  answers[0]({ live: false });
  answers[1]({ live: true, expiresAt: 1, moved: false, tooFast: false });
  await flush();
  assert.deepEqual([heard, ended], [[], []], 'an answer to a check-in that was given up on changes nothing');

  answers.at(-1)({ live: true, expiresAt: 1, moved: false, tooFast: false });
  await flush();
  assert.deepEqual(heard, [300_000], 'the answer to the latest check-in counts');
  loop.stop();
});

test('with the timers stopped and no connection, the session ends at its end time', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const endsAt = 10 * 60_000 + 10_000;
  const { loop, sent, ended, advanceByPositions } = loopHarness(() => {
    throw new Error('offline');
  }, endsAt);

  await loop.start(here);
  await advanceByPositions(10 * 60_000, here);
  assert.deepEqual(ended, [], 'live until the end time');
  await advanceByPositions(30_000, here);
  assert.deepEqual(ended, [10 * 60_000 + 30_000], 'ended by the first position delivered after it');

  const before = sent.length;
  await advanceByPositions(2 * 60_000, here);
  assert.equal(ended.length, 1, 'reported once');
  assert.equal(sent.length, before, 'nothing is sent after the end');
  assert.ok(sent.every((checkIn) => checkIn.at < endsAt));
});

test('at the end time the loop ends the session itself, without asking the server', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { loop, sent, heard, ended, advance } = loopHarness(undefined, 2 * 60_000);

  await loop.start(here);
  await advance(3 * 60_000);
  assert.deepEqual(ended, [2 * 60_000]);
  assert.deepEqual(sent.map((checkIn) => checkIn.at), [0, 60_000], 'the check-in due at the end time is not sent');
  assert.deepEqual(heard, [0, 60_000]);
});

test('a clock set back while live does not stop the check-ins', async (t) => {
  // The app's clock follows the server's and is corrected while live; a phone 8 minutes fast is
  // set back 8 minutes. The server ends a session after 5 minutes without a check-in.
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { loop, sent, advance, advanceByPositions, setClockBack } = loopHarness();

  await loop.start(here);
  await advance(60_000);
  assert.equal(sent.length, 2);

  setClockBack(8 * 60_000);
  await advanceByPositions(5 * 60_000, here);
  assert.ok(sent.length >= 2 + 5, `still a check-in every minute (${sent.length - 2} in the 5 minutes after)`);
  loop.stop();
});

// ---------------------------------------------------------------- what a check-in carries

function trackingHarness(reviewLocation) {
  let clock = 0;
  let deliver = null;
  const checkIns = []; // the position each check-in carried to the server
  const tracking = loadTypeScript('src/live/live-tracking.ts', {
    '@/data/api': {
      checkInLive: async (position) => {
        checkIns.push(position);
        return { live: true, expiresAt: 9e12, moved: false, tooFast: false };
      },
      getReviewLocation: async () => reviewLocation(),
    },
    '@/lib/live-check-in': policy,
    '@/lib/server-clock': { serverNow: () => clock },
    '@/live/check-in-loop': loadTypeScript('src/live/check-in-loop.ts', { '@/lib/live-check-in': policy }),
    '@/live/live-activity': {
      startLiveActivity: async () => {},
      renewLiveActivity: async () => {},
      endLiveActivity: async () => {},
    },
    '@/live/live-location': {
      startLiveLocation: async (_expiresAt, receiver) => {
        deliver = receiver;
        return 'background';
      },
      stopLiveLocation: async () => {},
    },
  });
  const goLive = async (position) => {
    await tracking.startLiveTracking({ startedAt: 0, expiresAt: 60 * 60_000 }, position, { onCheckedIn() {}, onEnded() {} });
    await flush();
  };
  // The phone delivers `position` a minute later.
  const arrive = async (position) => {
    clock += 60_000;
    deliver(position);
    await flush();
  };
  // The same, `meters` north of where it went live.
  const walkTo = (meters) => arrive(north(meters));
  return { checkIns, goLive, arrive, walkTo, stop: () => tracking.stopLiveTracking() };
}

const reviewPoint = { latitude: 49.2827, longitude: -123.1207 }; // the demonstration place

test("a store review account's check-ins carry no position", async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { checkIns, goLive, walkTo, stop } = trackingHarness(() => reviewPoint);

  await goLive({ ...reviewPoint, accuracy: 0 });
  await walkTo(100);
  await walkTo(200);
  await walkTo(300);
  assert.deepEqual(checkIns, [null, null, null, null], "the phone's position never leaves the phone");
  await stop();
});

test("an ordinary account's check-ins carry the phone's position", async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { checkIns, goLive, walkTo, stop } = trackingHarness(() => null);

  await goLive(here);
  await walkTo(100);
  await walkTo(200);
  assert.deepEqual(checkIns, [here, north(100), north(200)]);
  await stop();
});

test('until the server has said the account is an ordinary one, no position is sent', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  let online = false;
  const { checkIns, goLive, walkTo, stop } = trackingHarness(() => {
    if (!online) throw new Error('offline');
    return null;
  });

  await goLive(here);
  await walkTo(100);
  assert.deepEqual(checkIns, [null, null], 'the check-ins still go, without a position');
  online = true;
  await walkTo(200);
  assert.deepEqual(checkIns.at(-1), north(200), 'asked again, and sent once the server has answered');
  await stop();
});

test('a position goes with a check-in only when the phone says it is accurate to 150 m or better', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { checkIns, goLive, arrive, stop } = trackingHarness(() => null);
  await goLive(here);

  // An iPhone reports a negative accuracy for a position that is not valid.
  const cases = [[149, true], [150, true], [151, false], [800, false], [null, false], [-1, false]];
  for (const [accuracy, goes] of cases) {
    const position = { ...north(600), accuracy };
    await arrive(position);
    assert.deepEqual(checkIns.at(-1), goes ? position : null, `accuracy ${accuracy}`);
  }
  assert.equal(checkIns.length, 1 + cases.length, 'a position that is left out still counts as a check-in');
  await stop();
});

test('one rough position far away never reaches the server, so the live square stays put', async (t) => {
  // The server moves the square to any position more than 150 m off that the speed rule allows,
  // and after 6 minutes standing still that is about a kilometre.
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { checkIns, goLive, arrive, stop } = trackingHarness(() => null);

  await goLive(here);
  for (let minute = 1; minute <= 6; minute += 1) await arrive(here);
  await arrive({ ...north(600), accuracy: 800 }); // a cell-tower guess
  await arrive(here);

  assert.equal(checkIns.length, 9, 'a check-in every minute, the rough one included');
  assert.equal(checkIns[7], null, 'the rough position is left out of its check-in');
  assert.deepEqual(checkIns.filter(Boolean), Array(8).fill(here), 'the server only ever hears where the person stands');
  await stop();
});

test('a phone that only gives a rough location stays live where it went live', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { checkIns, goLive, arrive, stop } = trackingHarness(() => null);

  await goLive({ ...here, accuracy: 3000 });
  await arrive({ ...north(900), accuracy: 3000 });
  await arrive({ ...north(1800), accuracy: null });
  assert.deepEqual(checkIns, [null, null, null], 'checking in, with no position to move the square');
  await stop();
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

// ---------------------------------------------------------------- starting and stopping on the phone

// The real tracking, position and Live Activity modules on a stand-in phone: whether location
// updates run, which Live Activities are up, and what the server was sent.
function phoneHarness({ os }) {
  const clock = loadTypeScript('src/lib/server-clock.ts');
  const phone = { locating: false, onScreen: true, activities: [], checkIns: 0, busy: null };
  const liveLocation = loadTypeScript('src/live/live-location.ts', {
    'expo-location': {
      Accuracy: { Balanced: 3 },
      ActivityType: { Fitness: 3 },
      isBackgroundLocationAvailableAsync: async () => true,
      startLocationUpdatesAsync: async () => { phone.locating = true; },
      hasStartedLocationUpdatesAsync: async () => {
        await phone.busy;
        return phone.locating;
      },
      stopLocationUpdatesAsync: async () => { phone.locating = false; },
    },
    'expo-task-manager': { defineTask() {} },
    'react-native': { Platform: { OS: os } },
    '@/lib/format-time': loadTypeScript('src/lib/format-time.ts', { './server-clock': clock }),
    '@/lib/live-check-in': policy,
    '@/lib/server-clock': clock,
    '@/live/expo-go': { inExpoGo: false },
    '@/theme/tokens': { palette: { light: { live: '#DC2626' } } },
  });
  class File {
    constructor(...parts) { this.uri = parts.join('/'); }
    async copy() {}
  }
  const liveActivity = loadTypeScript('src/live/live-activity.ts', {
    'expo-asset': { Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: '/app/beacon.png' }) }) } },
    'expo-file-system': { File },
    'react-native': { Platform: { OS: os } },
    'expo-widgets': { widgetsDirectory: '/shared' },
    '@/assets/images/notification-icon.png': 1,
    '@/lib/server-clock': clock,
    '@/live/expo-go': { inExpoGo: false },
    '@/live/live-activity-layout': {
      default: {
        // iOS starts a Live Activity only for an app that is on screen.
        start: (props) => {
          if (!phone.onScreen) throw new Error('not in the foreground');
          const activity = { props, update: async () => {}, end: async () => { phone.activities.splice(phone.activities.indexOf(activity), 1); } };
          phone.activities.push(activity);
        },
        getInstances: () => [...phone.activities],
      },
    },
  });
  const tracking = loadTypeScript('src/live/live-tracking.ts', {
    '@/data/api': {
      checkInLive: async () => {
        phone.checkIns += 1;
        return { live: true, expiresAt: 9e12, moved: false, tooFast: false };
      },
      getReviewLocation: async () => null,
    },
    '@/lib/live-check-in': policy,
    '@/lib/server-clock': clock,
    '@/live/check-in-loop': loadTypeScript('src/live/check-in-loop.ts', { '@/lib/live-check-in': policy }),
    '@/live/live-activity': liveActivity,
    '@/live/live-location': liveLocation,
  });
  const session = { startedAt: Date.now(), expiresAt: Date.now() + 30 * 60_000 };
  const start = () => tracking.startLiveTracking(session, here, { onCheckedIn() {}, onEnded() {} });
  return { phone, tracking, liveLocation, session, start };
}

test('a stop that comes while a start is still clearing the last run leaves nothing running', async (t) => {
  // Tapping YAP again just as the button turns to LIVE: going offline arrives while the start
  // is still asking the phone whether old location updates need stopping.
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  for (const os of ['android', 'ios']) {
    const { phone, tracking, start } = phoneHarness({ os });
    let answer;
    phone.busy = new Promise((done) => { answer = done; });
    const starting = start();
    const stopping = tracking.stopLiveTracking();
    answer();
    await Promise.all([starting, stopping]);
    await flush();

    assert.equal(phone.locating, false, `${os}: no location updates, so no live notice`);
    assert.equal(phone.activities.length, 0, `${os}: no Live Activity`);
    assert.equal(phone.checkIns, 0, `${os}: no check-in`);
  }
});

test('a stop that comes while position updates are starting leaves none running', async () => {
  const { phone, liveLocation } = phoneHarness({ os: 'android' });
  let answer;
  phone.busy = new Promise((done) => { answer = done; });
  const received = [];
  const starting = liveLocation.startLiveLocation(9e12, (at) => received.push(at));
  const stopping = liveLocation.stopLiveLocation();
  answer();
  await Promise.all([starting, stopping]);
  assert.equal(phone.locating, false);
});

test('an ordinary start runs location updates, check-ins and, on iPhone, one Live Activity until stopped', async (t) => {
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  for (const [os, activities] of [['android', 0], ['ios', 1]]) {
    const { phone, tracking, start } = phoneHarness({ os });
    assert.equal(await start(), 'background');
    await flush();
    assert.equal(phone.locating, true, os);
    assert.equal(phone.checkIns, 1, os);
    assert.equal(phone.activities.length, activities, os);

    await tracking.stopLiveTracking();
    assert.equal(phone.locating, false, os);
    assert.equal(phone.activities.length, 0, os);
  }
});

test('on iPhone, a Live Activity refused because Yap was minimised starts once Yap is back on screen', async (t) => {
  // iOS starts location updates for an app that has just left the screen, but not a Live Activity.
  mock.timers.enable({ apis: ['setInterval'] });
  t.after(() => mock.timers.reset());
  const { phone, tracking, session, start } = phoneHarness({ os: 'ios' });
  phone.onScreen = false;
  assert.equal(await start(), 'background');
  assert.equal(phone.locating, true);
  assert.equal(phone.activities.length, 0, 'refused');

  await tracking.showLiveActivity();
  assert.equal(phone.activities.length, 0, 'and again while Yap is still minimised');

  phone.onScreen = true;
  await tracking.showLiveActivity();
  assert.equal(phone.activities.length, 1);
  assert.equal(phone.activities[0].props.endsAt, session.expiresAt, "counting down to the session's end");

  await tracking.showLiveActivity();
  assert.equal(phone.activities.length, 1, 'only one, however often Yap comes back');
  await tracking.stopLiveTracking();
  assert.equal(phone.activities.length, 0);
});

// ---------------------------------------------------------------- the say-hi notification

test('the say-hi notification names the person and the time the request really runs out', async () => {
  const clock = loadTypeScript('src/lib/server-clock.ts');
  const posted = [];
  const notifications = loadTypeScript('src/live/live-notifications.ts', {
    'expo-notifications': {
      AndroidImportance: { HIGH: 4, LOW: 2 },
      setNotificationHandler() {},
      setNotificationChannelAsync: async () => {},
      scheduleNotificationAsync: async (request) => { posted.push(request); },
    },
    'react-native': { Alert: { alert() {} }, Platform: { OS: 'android' } },
    '@/lib/format-time': loadTypeScript('src/lib/format-time.ts', { './server-clock': clock }),
    '@/lib/server-clock': clock,
  });
  // The phone's clock is 2 minutes behind the server's, and the request runs out at 3:45 PM on the phone.
  clock.syncServerClock(1_000_000 + 120_000, 1_000_000, 1_000_000);
  await notifications.notifySaidHi('Sam', new Date(2026, 11, 25, 15, 45).getTime() + 120_000);

  assert.equal(posted.length, 1);
  assert.equal(posted[0].content.title, 'Sam said hi');
  // "3:45 PM" where the phone shows 12-hour times, "15:45" where it shows 24-hour ones.
  assert.match(posted[0].content.body, /^Open Yap to answer by (3:45\sPM|15:45)\.$/u);
});

// ---------------------------------------------------------------- the store

function storeHarness({ startMode = 'background', restoredLive = null } = {}) {
  const constants = loadTypeScript('src/data/constants.ts');
  const tracking = { starts: [], stops: 0, shows: 0, callbacks: null };
  const notices = { saidHi: [], answerBy: [], ended: 0 };
  const listeners = { appState: null, incoming: null, auth: null };
  // What the server knows: the live session, a say-hi waiting and who sent it, the chat's status.
  const server = { now: 0, live: restoredLive, pending: null, pendingAsked: 0, from: 'Sam', chatStatus: 'accepted' };
  const api = {
    onAccountRestricted() {},
    onAuthStateChange(listener) { listeners.auth = listener; },
    getSessionUser: async () => ({ id: 'alice', email: 'alice@example.com' }),
    fetchMyAccount: async () => ({ profile: { id: 'alice', firstName: 'Alice' }, restricted: false }),
    blockedList: async () => [],
    myStatus: async () => ({ live: server.live, chatId: null, outgoing: null }),
    pendingIncoming: async () => {
      server.pendingAsked += 1;
      return server.pending;
    },
    subscribeIncoming: (_id, onRequest) => {
      listeners.incoming = onRequest;
      return () => {};
    },
    requestPerson: async () => ({ id: server.from.toLowerCase(), firstName: server.from }),
    respond: async () => {},
    subscribeChat: () => () => {},
    requestStatus: async () => server.chatStatus,
    goGreen: async (args) => {
      await tracking.whileGoingLive?.();
      server.live = { startedAt: 1000, expiresAt: 1000 + args.minutes * 60000, note: args.note };
      return { startedAt: server.live.startedAt, expiresAt: server.live.expiresAt };
    },
    goOffline: async () => { server.live = null; },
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
    '@/lib/server-clock': { serverNow: () => server.now },
    '@/state/saved-prefs': loadTypeScript('src/state/saved-prefs.ts', {
      '@react-native-async-storage/async-storage': storage,
      '@/data/constants': constants,
      '@/lib/live-duration': liveDuration,
    }),
    '@/live/live-notifications': {
      notifySaidHi: async (name, expiresAt) => {
        notices.saidHi.push(name);
        notices.answerBy.push(expiresAt);
      },
      notifyLiveEnded: async () => { notices.ended += 1; },
    },
    '@/live/live-tracking': {
      startLiveTracking: async (session, position, callbacks) => {
        tracking.starts.push({ session, position });
        tracking.callbacks = callbacks;
        return (await tracking.whileStarting?.()) ?? startMode;
      },
      stopLiveTracking: async () => { tracking.stops += 1; },
      showLiveActivity: async () => { tracking.shows += 1; },
    },
  });
  const read = () => store.useStore((state) => state);
  const toBackground = () => listeners.appState('background');
  const toScreen = async () => {
    listeners.appState('active');
    await flush();
  };
  return { store, read, tracking, notices, listeners, server, toBackground, toScreen };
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
  assert.deepEqual(notices.answerBy, [9e12], "with the request's own end time to answer by");

  await store.respondToIncoming(false);
  listeners.appState('active');
  await flush();
  listeners.incoming({ id: 'r2', expiresAt: 9e12 });
  await flush();
  assert.equal(read().incoming.id, 'r2');
  assert.deepEqual(notices.saidHi, ['Sam'], 'on screen the request screen is enough');
});

test('a say-hi that ran out unanswered in the background does not hold back the next one', async () => {
  // Android stops timers in the background, the request screen's countdown among them, so
  // nothing there clears a request when its 5 minutes are up.
  const { store, read, tracking, notices, listeners, server, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 60, note: '', ...position });
  await flush();
  toBackground();

  server.pending = { id: 'r1', expiresAt: 5 * 60_000 };
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.deepEqual(notices.saidHi, ['Sam']);

  server.now = 15 * 60_000;
  server.from = 'Alex';
  server.pending = { id: 'r2', expiresAt: 20 * 60_000 };
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.equal(read().incoming.id, 'r2', 'found by the check-in');
  assert.deepEqual(notices.saidHi, ['Sam', 'Alex']);

  server.now = 30 * 60_000;
  server.from = 'Kim';
  listeners.incoming({ id: 'r3', expiresAt: 35 * 60_000 });
  await flush();
  assert.equal(read().incoming.id, 'r3', 'or brought by the connection');
  assert.deepEqual(notices.saidHi, ['Sam', 'Alex', 'Kim']);
});

test('a say-hi that has already run out when the phone hears of it raises no notification', async () => {
  const { store, read, tracking, notices, listeners, server, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 60, note: '', ...position });
  await flush();
  toBackground();
  server.now = 10 * 60_000;

  listeners.incoming({ id: 'late1', expiresAt: 10 * 60_000 });
  await flush();
  server.pending = { id: 'late2', expiresAt: 9 * 60_000 };
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.deepEqual(notices.saidHi, [], 'nothing to answer any more');
  assert.equal(read().incoming, null);

  server.pending = { id: 'r3', expiresAt: 10 * 60_000 + 1 };
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.deepEqual(notices.saidHi, ['Sam'], 'one that can still be answered is announced');
});

test('a chat the other person ended while Yap was in the background does not hold back a say-hi', async () => {
  const { store, read, tracking, notices, listeners, server, toBackground } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 60, note: '', ...position });
  await flush();
  listeners.incoming({ id: 'chat1', expiresAt: 5 * 60_000 });
  await flush();
  await store.respondToIncoming(true);
  assert.equal(read().chat.status, 'active');
  toBackground();

  server.from = 'Alex';
  server.pending = { id: 'r2', expiresAt: 9e12 };
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.equal(read().incoming, null, 'one conversation at a time while the chat is on');

  server.chatStatus = 'ended'; // and the connection that would have said so is down
  tracking.callbacks.onCheckedIn();
  await flush();
  assert.equal(read().chat.status, 'other-cancelled');
  assert.equal(read().incoming.id, 'r2');
  assert.deepEqual(notices.saidHi, ['Alex']);
});

test('going live with Yap already minimised starts tracking once Yap is back on screen', async () => {
  // Finding a position and the server's answer take seconds, and neither phone lets background
  // location or the live notice start from the background.
  const { store, read, tracking, toBackground, toScreen } = storeHarness();
  await store.init();
  tracking.whileGoingLive = toBackground;
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  assert.equal(tracking.starts.length, 0, 'nothing is started from the background');

  await toScreen();
  assert.equal(tracking.starts.length, 1);
  assert.equal(tracking.starts[0].session.expiresAt, 1000 + 30 * 60000);
  assert.equal(read().liveLocation, 'background');
});

test('Yap minimised while tracking was starting: it is started again once Yap is back', async () => {
  const { store, read, tracking, toBackground, toScreen } = storeHarness();
  await store.init();
  tracking.whileStarting = () => {
    // The phone refuses to start background location from the background.
    toBackground();
    tracking.whileStarting = null;
    return 'foreground';
  };
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  assert.equal(tracking.starts.length, 1);
  assert.equal(read().liveLocation, null, 'not taken as a phone that has to keep Yap open');

  await toScreen();
  assert.equal(tracking.starts.length, 2);
  assert.equal(read().liveLocation, 'background');
});

test('back on screen with the session already tracked, the Live Activity gets another try', async () => {
  // iOS refuses a Live Activity when Yap was minimised while tracking started, although location
  // did start, so the session counts as tracked.
  const { store, tracking, toBackground, toScreen } = storeHarness();
  await store.init();
  await store.goGreen({ minutes: 30, note: '', ...position });
  await flush();
  assert.equal(tracking.shows, 0);

  toBackground();
  await toScreen();
  assert.equal(tracking.shows, 1);
  assert.equal(tracking.starts.length, 1, 'without starting the tracking over');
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
