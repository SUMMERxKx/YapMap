// The phone's position while live, in the foreground and the background.
//
// In a real build this is expo-location's background location updates. They need only the
// "While using the app" permission because they always start from a tap in the app:
// - iPhone: the `location` background mode keeps Yap running with the blue location pill.
// - Android: a location foreground service shows the "You're live on Yap" notice.
// In Expo Go, or if the phone refuses to start them, a plain watcher gives positions while Yap is
// on screen only, and the caller tells the person to keep Yap open.

import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { formatTimeOfDay } from '@/lib/format-time';
import { CHECK_IN_EVERY_MS, type LivePosition } from '@/lib/live-check-in';
import { toPhoneTime } from '@/lib/server-clock';
import { inExpoGo } from '@/live/expo-go';
import { palette } from '@/theme/tokens';

const LIVE_LOCATION_TASK = 'yap-live-location';

export const LIVE_NOTICE_TITLE = "You're live on Yap";

/** The Android notice text, with the session's real end time on the phone's clock. */
export function liveNoticeText(expiresAt: number) {
  return `Visible nearby until ${formatTimeOfDay(toPhoneTime(expiresAt))}. Tap to open Yap.`;
}

type Listener = (position: LivePosition) => void;

// Who receives positions. Null when nothing is live in this JS context, for example when Android
// restarted the service on its own after the app was closed.
let listener: Listener | null = null;
let watcher: Location.LocationSubscription | null = null;

function toPosition(location: Location.LocationObject): LivePosition {
  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy,
  };
}

// Defined when this module loads (the store imports it, and the root layout loads the store),
// which background delivery needs. Expo Go has no background tasks, so the task manager is only
// loaded in a real build.
if (!inExpoGo) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const TaskManager = require('expo-task-manager') as typeof import('expo-task-manager');
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LIVE_LOCATION_TASK, async ({ data }) => {
    if (!listener) {
      // Nothing is live here to send positions for. The server ends the session on its own.
      await Location.stopLocationUpdatesAsync(LIVE_LOCATION_TASK).catch(() => undefined);
      return;
    }
    const latest = data?.locations?.at(-1);
    if (latest) listener(toPosition(latest));
  });
}

async function startBackgroundUpdates(expiresAt: number) {
  if (inExpoGo || !(await Location.isBackgroundLocationAvailableAsync())) return false;
  try {
    await Location.startLocationUpdatesAsync(LIVE_LOCATION_TASK, {
      // About 100 m, mostly from Wi-Fi and cell towers: the server keeps only 100 m squares.
      accuracy: Location.Accuracy.Balanced,
      // iPhone sends a position for every 50 m walked and keeps Yap's timers running meanwhile.
      // Android stops an app's timers in the background, so it sends a position every half
      // minute, moved or not: each one lets the check-in loop see whether a check-in is due.
      distanceInterval: Platform.OS === 'android' ? 0 : 50,
      timeInterval: CHECK_IN_EVERY_MS / 2, // Android
      activityType: Location.ActivityType.Fitness, // iPhone: someone walking around
      pausesUpdatesAutomatically: false, // iPhone keeps Yap running for the whole session
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: LIVE_NOTICE_TITLE,
        notificationBody: liveNoticeText(expiresAt),
        notificationColor: palette.light.live,
        // Swiping Yap away stops the notice and the updates straight away.
        killServiceOnDestroy: true,
      },
    });
    return true;
  } catch {
    return false;
  }
}

async function startForegroundWatcher(receiver: Listener) {
  try {
    const subscription = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 60 * 1000 },
      (location) => listener?.(toPosition(location)),
    );
    if (listener === receiver) watcher = subscription;
    else subscription.remove(); // stopped while starting
  } catch {
    // No positions. The check-ins still go, from where the person went live.
  }
}

/**
 * Starts delivering positions to `receiver` for the live session ending at `expiresAt` (the
 * server's clock). Call it while Yap is on screen. Resolves to 'background' when positions keep
 * coming with Yap in the background, or 'foreground' when they only come while Yap is open.
 */
export async function startLiveLocation(expiresAt: number, receiver: Listener): Promise<'background' | 'foreground'> {
  const stopped = stopLiveLocation();
  listener = receiver;
  await stopped;
  if (listener !== receiver) return 'foreground'; // stopped before anything started
  const background = await startBackgroundUpdates(expiresAt);
  if (listener !== receiver) {
    // Stopped while starting: leave nothing running.
    if (background) await Location.stopLocationUpdatesAsync(LIVE_LOCATION_TASK).catch(() => undefined);
    return background ? 'background' : 'foreground';
  }
  if (background) return 'background';
  await startForegroundWatcher(receiver);
  return 'foreground';
}

/** Stops every position source and the Android notice. Safe to call when nothing runs. */
export async function stopLiveLocation() {
  listener = null;
  watcher?.remove();
  watcher = null;
  if (inExpoGo) return;
  if (await Location.hasStartedLocationUpdatesAsync(LIVE_LOCATION_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(LIVE_LOCATION_TASK).catch(() => undefined);
  }
}
