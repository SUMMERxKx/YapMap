// Checks in with the server while live: right away, then whenever a minute has passed since the
// last check-in. Two things ask whether one is due: a timer, and every position the phone
// delivers. Android stops an app's timers while it is in the background, so there the positions
// (live-location.ts asks for one every half minute) are what keep the check-ins going.
// One check-in at a time. Platform-free, so it is tested without a phone
// (scripts/tests/background-live.test.cjs).

import type { LiveCheckIn } from '@/data/api';
import { checkInDue, type LivePosition } from '@/lib/live-check-in';

/** How often the timer looks whether a check-in is due. */
const TICK_MS = 15 * 1000;

type Options = {
  checkIn: (position: LivePosition | null) => Promise<LiveCheckIn>;
  onCheckedIn: () => void; // the server heard from the phone and the session goes on
  onEnded: () => void; // the server says the session is over
  now?: () => number;
};

export function createCheckInLoop({ checkIn, onCheckedIn, onEnded, now = Date.now }: Options) {
  let position: LivePosition | null = null;
  let lastAt: number | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;
  let sending: Promise<void> | null = null;

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  async function send() {
    lastAt = now();
    try {
      const result = await checkIn(position);
      if (stopped) return;
      if (result.live) {
        // tooFast: the square stays where it was, and later check-ins keep trying.
        onCheckedIn();
      } else {
        stop();
        onEnded();
      }
    } catch {
      // Offline or refused. The next check-in is due a minute after this one.
    }
  }

  function checkInIfDue() {
    if (stopped || !checkInDue(lastAt, now())) return Promise.resolve();
    sending ??= send().finally(() => {
      sending = null;
    });
    return sending;
  }

  return {
    /** Starts checking in, from `initial` when the position at going live is known. */
    start(initial: LivePosition | null) {
      if (timer || stopped) return Promise.resolve();
      position = initial;
      timer = setInterval(() => void checkInIfDue(), TICK_MS);
      return checkInIfDue();
    },
    /** A new position from the phone. It goes with the next check-in, now if one is due. */
    onPosition(next: LivePosition) {
      position = next;
      void checkInIfDue();
    },
    stop,
  };
}
