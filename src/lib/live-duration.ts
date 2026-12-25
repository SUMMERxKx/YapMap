// How long a live session lasts: the allowed range in minutes, reading a typed length, and live
// preferences while they are being edited. No React in here, so it's trivial to test and reuse.

import { LIVE_MINUTES } from '@/data/constants';
import type { LivePreferences } from '@/state/saved-prefs';

/** The nearest length allowed: a whole number of minutes, kept within the range. */
export function clampLiveMinutes(minutes: number) {
  if (!Number.isFinite(minutes)) return LIVE_MINUTES.default;
  return Math.min(Math.max(Math.round(minutes), LIVE_MINUTES.min), LIVE_MINUTES.max);
}

/**
 * The length typed into the duration box, or null when it can't be used: nothing typed,
 * anything but whole minutes (letters, a decimal point, a minus sign), or outside the range.
 */
export function readLiveMinutes(text: string): number | null {
  const typed = text.trim();
  if (!/^\d+$/.test(typed)) return null;
  const minutes = Number(typed);
  if (minutes < LIVE_MINUTES.min || minutes > LIVE_MINUTES.max) return null;
  return minutes;
}

/** Live preferences while they are being edited: the minutes exactly as typed. */
export type LivePreferencesDraft = { minutes: string; note: string };

export function draftFromPreferences(preferences: LivePreferences): LivePreferencesDraft {
  return { minutes: String(preferences.minutes), note: preferences.note };
}

/** The preferences to save, or null while the typed minutes can't be used. */
export function preferencesFromDraft(draft: LivePreferencesDraft): LivePreferences | null {
  const minutes = readLiveMinutes(draft.minutes);
  if (minutes === null) return null;
  return { minutes, note: draft.note };
}
