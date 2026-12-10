// Small things to remember on this phone between launches, per account: how many times
// the chat safety tip has been shown, the events radius, and live session preferences.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { EVENT_RADIUS_KM, LIMITS, LIVE_MINUTES } from '@/data/constants';
import type { Availability } from '@/data/types';
import { clampLiveMinutes } from '@/lib/live-duration';

export type LivePreferences = Pick<Availability, 'minutes' | 'note'>;
export const DEFAULT_LIVE_PREFERENCES: LivePreferences = { minutes: LIVE_MINUTES.default, note: '' };

export type SavedPrefs = { safetyTipViews: number; eventRadiusKm: number; livePreferences: LivePreferences };

const DEFAULT_PREFS: SavedPrefs = { safetyTipViews: 0, eventRadiusKm: EVENT_RADIUS_KM.default, livePreferences: DEFAULT_LIVE_PREFERENCES };

function storageKey(userId: string) {
  return `yap.prefs.${userId}`;
}

/** The saved prefs for this account, or the defaults when nothing was saved (or it can't be read). */
export async function loadPrefs(userId: string): Promise<SavedPrefs> {
  try {
    const saved = await AsyncStorage.getItem(storageKey(userId));
    if (!saved) return DEFAULT_PREFS;
    const parsed = JSON.parse(saved) as Partial<SavedPrefs>;
    let safetyTipViews = 0;
    if (typeof parsed.safetyTipViews === 'number') {
      safetyTipViews = parsed.safetyTipViews;
    }
    let eventRadiusKm = DEFAULT_PREFS.eventRadiusKm;
    if (typeof parsed.eventRadiusKm === 'number') {
      eventRadiusKm = clampRadiusKm(parsed.eventRadiusKm);
    }
    const live = parsed.livePreferences;
    const minutes = live?.minutes;
    const livePreferences: LivePreferences = {
      // A saved length outside 5 to 60 minutes (such as an older 120) becomes the nearest one allowed.
      minutes: typeof minutes === 'number' ? clampLiveMinutes(minutes) : LIVE_MINUTES.default,
      note: typeof live?.note === 'string' ? live.note.slice(0, LIMITS.note) : '',
    };
    return { safetyTipViews, eventRadiusKm, livePreferences };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Returns the write so preference screens can report a storage failure. */
export function savePrefs(userId: string, prefs: SavedPrefs) {
  return AsyncStorage.setItem(storageKey(userId), JSON.stringify(prefs));
}

/** Forgets what was saved for this account (when the account is deleted). */
export function forgetPrefs(userId: string) {
  AsyncStorage.removeItem(storageKey(userId)).catch(() => {});
}

/** A whole number of kilometres inside the allowed range. */
export function clampRadiusKm(km: number) {
  return Math.min(Math.max(Math.round(km), EVENT_RADIUS_KM.min), EVENT_RADIUS_KM.max);
}
