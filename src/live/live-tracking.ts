// Everything that keeps a live session going on the phone, started and stopped by the store:
// - the position updates (live-location.ts), with the Android notice
// - the iPhone Live Activity (live-activity.ts)
// - the check-ins with the server (check-in-loop.ts)

import { checkInLive, getReviewLocation } from '@/data/api';
import { accurateEnough, type LivePosition } from '@/lib/live-check-in';
import { serverNow } from '@/lib/server-clock';
import { createCheckInLoop } from '@/live/check-in-loop';
import { endLiveActivity, renewLiveActivity, startLiveActivity } from '@/live/live-activity';
import { startLiveLocation, stopLiveLocation } from '@/live/live-location';

// With Yap on screen again: starts the iPhone Live Activity if iOS refused it before.
export { showLiveActivity } from '@/live/live-activity';

export type LiveLocationMode = 'background' | 'foreground';

type Session = { startedAt: number; expiresAt: number };

type Callbacks = {
  onCheckedIn: () => void; // the server heard from the phone and the session goes on
  onEnded: () => void; // the session is over: its time is up, or the server stopped hearing from us
};

let loop: ReturnType<typeof createCheckInLoop> | null = null;
let stops = 0; // counts stops, so a start that a stop has overtaken starts nothing

/**
 * Starts tracking a live session. Call it while Yap is on screen. Resolves to 'background' when
 * the session keeps going with Yap in the background, or 'foreground' when Yap has to stay open.
 * A stop that comes in before this has finished wins: nothing is left running.
 */
export async function startLiveTracking(
  session: Session,
  initial: LivePosition | null,
  callbacks: Callbacks,
): Promise<LiveLocationMode> {
  const stopped = stopLiveTracking();
  const thisStart = stops;
  await stopped;
  if (thisStart !== stops) return 'foreground';
  // A store review account stands at the demonstration place, so its phone's position never
  // leaves the phone: it checks in without one. So does everyone until the server has said
  // which kind of account this is, and so does a phone whose position is too rough to move the
  // live square.
  let sendsPosition: boolean | null = null;
  const thisLoop = createCheckInLoop({
    checkIn: async (position) => {
      const accurate = accurateEnough(position) ? position : null;
      if (accurate && sendsPosition === null) {
        sendsPosition = await getReviewLocation().then((review) => review === null, () => null);
      }
      return checkInLive(sendsPosition ? accurate : null);
    },
    endsAt: session.expiresAt,
    now: serverNow,
    onCheckedIn: () => {
      void renewLiveActivity();
      callbacks.onCheckedIn();
    },
    onEnded: callbacks.onEnded,
  });
  loop = thisLoop;
  void thisLoop.start(initial);

  const mode = await startLiveLocation(session.expiresAt, thisLoop.onPosition);
  if (thisStart === stops && mode === 'background') await startLiveActivity(session.startedAt, session.expiresAt);
  return mode;
}

/**
 * Stops everything: position updates, the notice or Live Activity, and the check-ins. Also
 * removes a notice or Live Activity left by a run of Yap that was closed while live.
 */
export async function stopLiveTracking() {
  stops += 1;
  loop?.stop();
  loop = null;
  await Promise.all([stopLiveLocation(), endLiveActivity()]);
}
