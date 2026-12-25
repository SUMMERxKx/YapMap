// How long a live session lasts: the allowed range in minutes and the lengths on offer.
// No React in here, so it's trivial to test and reuse.

import { LIVE_MINUTES } from '@/data/constants';

/** The nearest length the picker can show: rounded to a 5-minute step, kept within the range. */
export function clampLiveMinutes(minutes: number) {
  if (!Number.isFinite(minutes)) return LIVE_MINUTES.default;
  const stepped = Math.round(minutes / LIVE_MINUTES.step) * LIVE_MINUTES.step;
  return Math.min(Math.max(stepped, LIVE_MINUTES.min), LIVE_MINUTES.max);
}

/** Every length the duration wheel offers, shortest first: 5, 10, 15 and on to 60. */
export function liveMinuteChoices() {
  const choices: number[] = [];
  for (let minutes = LIVE_MINUTES.min; minutes <= LIVE_MINUTES.max; minutes += LIVE_MINUTES.step) {
    choices.push(minutes);
  }
  return choices;
}
