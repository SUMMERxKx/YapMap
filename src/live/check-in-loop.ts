// Checks in with the server while live: right away, again about once a minute, and sooner when
// the phone has walked somewhere new. One check-in at a time. Platform-free, so it is tested
// without a phone (scripts/tests/background-live.test.cjs).

import type { LiveCheckIn } from '@/data/api';
import { checkInDue, movedEnoughToCheckIn, type LastCheckIn, type LivePosition } from '@/lib/live-check-in';

/** How often the loop looks whether the regular check-in is due. */
const TICK_MS = 15 * 1000;

type Options = {
  checkIn: (position: LivePosition | null) => Promise<LiveCheckIn>;
  onEnded: () => void; // the server says the session is over
  now?: () => number;
};

export function createCheckInLoop({ checkIn, onEnded, now = Date.now }: Options) {
  let position: LivePosition | null = null;
  let last: LastCheckIn | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;
  let sending: Promise<void> | null = null;
  let sendAgain = false;

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  async function sendOnce() {
    const sentPosition = position;
    const at = now();
    try {
      const result = await checkIn(sentPosition);
      if (stopped) return;
      last = { at, position: sentPosition };
      if (!result.live) {
        stop();
        onEnded();
      }
      // tooFast: the square stays where it was, and later check-ins keep trying.
    } catch {
      // Offline or refused. Wait for the next regular check-in rather than retrying at once.
      if (!stopped) last = { at, position: last?.position ?? null };
    }
  }

  async function send() {
    if (stopped) return;
    if (sending) {
      sendAgain = true;
      return sending;
    }
    sending = (async () => {
      do {
        sendAgain = false;
        await sendOnce();
      } while (sendAgain && !stopped);
    })();
    try {
      await sending;
    } finally {
      sending = null;
    }
  }

  return {
    /** Starts checking in, from `initial` when the position at going live is known. */
    start(initial: LivePosition | null) {
      if (timer || stopped) return Promise.resolve();
      position = initial;
      timer = setInterval(() => {
        if (checkInDue(last, now())) void send();
      }, TICK_MS);
      return send();
    },
    /** A new position from the phone. Checks in now if it has moved far enough. */
    onPosition(next: LivePosition) {
      position = next;
      if (!stopped && movedEnoughToCheckIn(last, next, now())) void send();
    },
    stop,
  };
}
