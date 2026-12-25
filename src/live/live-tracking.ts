// Everything that keeps a live session going on the phone, started and stopped by the store:
// - the position updates (live-location.ts), with the Android notice
// - the iPhone Live Activity (live-activity.ts)
// - the check-ins with the server (check-in-loop.ts)

import { checkInLive } from '@/data/api';
import type { LivePosition } from '@/lib/live-check-in';
import { createCheckInLoop } from '@/live/check-in-loop';
import { endLiveActivity, startLiveActivity } from '@/live/live-activity';
import { startLiveLocation, stopLiveLocation } from '@/live/live-location';

export type LiveLocationMode = 'background' | 'foreground';

type Session = { startedAt: number; expiresAt: number };

type Callbacks = {
  onEnded: () => void; // the server ended the session (time ran out, or it stopped hearing from us)
  onLost: () => void; // the phone stopped giving positions
  onPosition: () => void; // a position arrived, so location works (again)
};

let loop: ReturnType<typeof createCheckInLoop> | null = null;
let starts = 0; // counts starts, so a stop during a slow start wins

/**
 * Starts tracking a live session. Call it while Yap is on screen. Resolves to 'background' when
 * the session keeps going with Yap in the background, or 'foreground' when Yap has to stay open.
 */
export async function startLiveTracking(
  session: Session,
  initial: LivePosition | null,
  callbacks: Callbacks,
): Promise<LiveLocationMode> {
  await stopLiveTracking();
  starts += 1;
  const thisStart = starts;
  const thisLoop = createCheckInLoop({ checkIn: checkInLive, onEnded: callbacks.onEnded });
  loop = thisLoop;
  void thisLoop.start(initial);

  const mode = await startLiveLocation(session.expiresAt, {
    onPosition: (position) => {
      callbacks.onPosition();
      thisLoop.onPosition(position);
    },
    onLost: callbacks.onLost,
  });
  if (thisStart === starts && mode === 'background') await startLiveActivity(session.startedAt, session.expiresAt);
  return mode;
}

/** Stops everything: position updates, the notice or Live Activity, and the check-ins. */
export async function stopLiveTracking() {
  starts += 1;
  loop?.stop();
  loop = null;
  await Promise.all([stopLiveLocation(), endLiveActivity()]);
}
