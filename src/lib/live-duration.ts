// How long a live session lasts: the allowed range, and how a length is written.
// No React in here, so they're trivial to test and reuse.

import { LIVE_MINUTES } from '@/data/constants';

/** True for a length the picker can show: whole minutes, in range, on a 5-minute step. */
export function isLiveMinutes(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= LIVE_MINUTES.min &&
    value <= LIVE_MINUTES.max &&
    value % LIVE_MINUTES.step === 0
  );
}

/** The nearest length the picker can show: rounded to a 5-minute step, kept within the range. */
export function clampLiveMinutes(minutes: number) {
  if (!Number.isFinite(minutes)) return LIVE_MINUTES.default;
  const stepped = Math.round(minutes / LIVE_MINUTES.step) * LIVE_MINUTES.step;
  return Math.min(Math.max(stepped, LIVE_MINUTES.min), LIVE_MINUTES.max);
}

/** "45 min", "2 h", "1 h 30 min". */
export function formatLiveDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const extraMinutes = minutes % 60;
  if (hours === 0) return `${extraMinutes} min`;
  if (extraMinutes === 0) return `${hours} h`;
  return `${hours} h ${extraMinutes} min`;
}

/** The same length in words, for screen readers: "1 hour 30 minutes". */
export function speakLiveDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const extraMinutes = minutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(hours === 1 ? '1 hour' : `${hours} hours`);
  if (extraMinutes > 0 || hours === 0) parts.push(extraMinutes === 1 ? '1 minute' : `${extraMinutes} minutes`);
  return parts.join(' ');
}
