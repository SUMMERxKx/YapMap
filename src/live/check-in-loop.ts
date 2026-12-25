// Checks in with the server while live: right away, then whenever a minute has passed since the
// last check-in, and ends the session on the phone when its time is up. Two things ask whether
// either is due: a timer, and every position the phone delivers. Android stops an app's timers
// while it is in the background, so there the positions (live-location.ts asks for one every half
// minute) are what keep this going. Nothing here waits for the network: a check-in still
// unanswered when the next one is due is given up on. Platform-free, so it is tested without a
// phone (scripts/tests/background-live.test.cjs).

import type { LiveCheckIn } from '@/data/api';
import { checkInDue, type LivePosition } from '@/lib/live-check-in';

/** How often the timer looks whether a check-in is due. */
const TICK_MS = 15 * 1000;

type Options = {
  checkIn: (position: LivePosition | null) => Promise<LiveCheckIn>;
  endsAt: number; // when the session's time is up, on the clock `now` reads
  onCheckedIn: () => void; // the server heard from the phone and the session goes on
  onEnded: () => void; // the session is over: its time is up, or the server says so
  now?: () => number;
};

export function createCheckInLoop({ checkIn, endsAt, onCheckedIn, onEnded, now = Date.now }: Options) {
  let position: LivePosition | null = null;
  let lastAt: number | null = null;
  let sent = 0; // counts check-ins, so only the answer to the latest one is used
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  function end() {
    stop();
    onEnded();
  }

  async function send() {
    lastAt = now();
    sent += 1;
    const mine = sent;
    try {
      const result = await checkIn(position);
      if (stopped || mine !== sent) return;
      // tooFast: the square stays where it was, and later check-ins keep trying.
      if (result.live) onCheckedIn();
      else end();
    } catch {
      // Offline or refused. The next check-in is due a minute after this one.
    }
  }

  function look() {
    if (stopped) return Promise.resolve();
    if (now() >= endsAt) {
      end();
      return Promise.resolve();
    }
    return checkInDue(lastAt, now()) ? send() : Promise.resolve();
  }

  return {
    /** Starts checking in, from `initial` when the position at going live is known. */
    start(initial: LivePosition | null) {
      if (timer || stopped) return Promise.resolve();
      position = initial;
      timer = setInterval(() => void look(), TICK_MS);
      return look();
    },
    /** A new position from the phone. It goes with the next check-in, now if one is due. */
    onPosition(next: LivePosition) {
      position = next;
      void look();
    },
    stop,
  };
}
