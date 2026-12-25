// Starts and ends the iPhone Live Activity for a live session. Does nothing on Android (it has the
// location notice instead) and in Expo Go (which has no expo-widgets).

import { Platform } from 'react-native';

import { toPhoneTime } from '@/lib/server-clock';
import { inExpoGo } from '@/live/expo-go';
import type { LiveActivityProps } from '@/live/live-activity-layout';
import type { LiveActivityFactory } from 'expo-widgets';

// Opens Yap on Go live when the activity is tapped.
const GO_LIVE_URL = 'yap:///';

let factory: LiveActivityFactory<LiveActivityProps> | null | undefined;

function liveActivities() {
  if (factory !== undefined) return factory;
  factory = null;
  if (Platform.OS !== 'ios' || inExpoGo) return factory;
  try {
    // Loaded only here, so Expo Go and Android never touch the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    factory = (require('@/live/live-activity-layout') as typeof import('@/live/live-activity-layout')).default;
  } catch {
    factory = null;
  }
  return factory;
}

/** Ends every Yap Live Activity straight away, including any left from before a restart. */
export async function endLiveActivity() {
  const activities = liveActivities();
  if (!activities) return;
  await Promise.all(activities.getInstances().map((activity) => activity.end('immediate').catch(() => undefined)));
}

/**
 * Shows the Live Activity for the session from `startedAt` to `expiresAt` (the server's clock).
 * Call it while Yap is on screen: iOS starts Live Activities only from the foreground. A person who
 * turned Live Activities off in Settings simply doesn't get one.
 */
export async function startLiveActivity(startedAt: number, expiresAt: number) {
  const activities = liveActivities();
  if (!activities) return;
  await endLiveActivity();
  const endsAt = toPhoneTime(expiresAt);
  try {
    activities.start({ startedAt: toPhoneTime(startedAt), endsAt }, GO_LIVE_URL, new Date(endsAt));
  } catch {
    // Live Activities are off for Yap, or the system refused. The blue location pill still shows.
  }
}
