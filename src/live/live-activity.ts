// Starts, renews and ends the iPhone Live Activity for a live session. Does nothing on Android (it
// has the location notice instead) and in Expo Go (which has no expo-widgets).

import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { toPhoneTime } from '@/lib/server-clock';
import { inExpoGo } from '@/live/expo-go';
import type { LiveActivityProps } from '@/live/live-activity-layout';
import type { LiveActivityFactory } from 'expo-widgets';

// Opens Yap on Go live when the activity is tapped.
const GO_LIVE_URL = 'yap:///';

// The server ends a session it hasn't heard from for 5 minutes. That long after the last check-in
// the activity can no longer say the person is live, so iOS marks it stale then, by itself, also
// with Yap asleep or swiped away. The layout greys out when stale.
const STALE_AFTER_MS = 5 * 60 * 1000;

type Widgets = {
  activities: LiveActivityFactory<LiveActivityProps>;
  directory: string; // shared by Yap and its widget extension, which can't read Yap's own files
};

let widgets: Widgets | null | undefined;

function liveActivities() {
  if (widgets !== undefined) return widgets;
  widgets = null;
  if (Platform.OS !== 'ios' || inExpoGo) return widgets;
  try {
    // Loaded only here, so Expo Go and Android never touch the native module.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { widgetsDirectory } = require('expo-widgets') as typeof import('expo-widgets');
    const layout = require('@/live/live-activity-layout') as typeof import('@/live/live-activity-layout');
    /* eslint-enable @typescript-eslint/no-require-imports */
    if (widgetsDirectory) widgets = { activities: layout.default, directory: widgetsDirectory };
  } catch {
    widgets = null;
  }
  return widgets;
}

// What the activity that should be on screen shows. Null when there should be none.
let shown: LiveActivityProps | null = null;

/** Stale 5 minutes from now, or at the session's end if that comes first. */
function staleDate(props: LiveActivityProps) {
  return new Date(Math.min(Date.now() + STALE_AFTER_MS, props.endsAt));
}

/** Ends every Yap Live Activity straight away, including any left from before a restart. */
export async function endLiveActivity() {
  shown = null;
  const activities = liveActivities()?.activities;
  if (!activities) return;
  await Promise.all(activities.getInstances().map((activity) => activity.end('immediate').catch(() => undefined)));
}

/**
 * Shows the Live Activity for the session from `startedAt` to `expiresAt` (the server's clock).
 * Call it while Yap is on screen: iOS starts Live Activities only from the foreground. A person who
 * turned Live Activities off in Settings simply doesn't get one.
 */
export async function startLiveActivity(startedAt: number, expiresAt: number) {
  const loaded = liveActivities();
  if (!loaded) return;
  // The Live Beacon is drawn from an image file. The widget extension can only read files in the
  // shared directory, so the mark is copied there first.
  const beacon = new File(loaded.directory, 'live-beacon.png');
  const props = { startedAt: toPhoneTime(startedAt), endsAt: toPhoneTime(expiresAt), beacon: beacon.uri };
  shown = props;
  try {
    const mark = await Asset.fromModule(require('@/assets/images/notification-icon.png')).downloadAsync();
    if (!mark.localUri) throw new Error('The Live Beacon image is missing.');
    await new File(mark.localUri).copy(beacon, { overwrite: true });
    if (shown !== props) return; // ended while the image was being copied
    loaded.activities.start(props, GO_LIVE_URL, staleDate(props));
  } catch {
    // Live Activities are off for Yap, or the system refused. The blue location pill still shows.
    if (shown === props) shown = null;
  }
}

/** After a check-in: the activity stays fresh for another 5 minutes. */
export async function renewLiveActivity() {
  const activities = liveActivities()?.activities;
  const props = shown;
  if (!activities || !props) return;
  await Promise.all(
    activities.getInstances().map((activity) => activity.update(props, staleDate(props)).catch(() => undefined)),
  );
}
