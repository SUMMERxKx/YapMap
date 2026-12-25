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

// The Live Beacon mark, in the directory Yap shares with its widget extension.
const BEACON_FILE = 'live-beacon.png';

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

// The activity the live session should have, and whether iOS has started it. Null when there
// should be none.
let wanted: { props: LiveActivityProps; started: boolean } | null = null;

/** Stale 5 minutes from now, or at the session's end if that comes first. */
function staleDate(props: LiveActivityProps) {
  return new Date(Math.min(Date.now() + STALE_AFTER_MS, props.endsAt));
}

/** Ends every Yap Live Activity straight away, including any left from before a restart. */
export async function endLiveActivity() {
  wanted = null;
  const activities = liveActivities()?.activities;
  if (!activities) return;
  await Promise.all(activities.getInstances().map((activity) => activity.end('immediate').catch(() => undefined)));
}

/**
 * Shows the Live Activity for the session from `startedAt` to `expiresAt` (the server's clock). A
 * person who turned Live Activities off in Settings simply doesn't get one.
 */
export async function startLiveActivity(startedAt: number, expiresAt: number) {
  const loaded = liveActivities();
  if (!loaded) return;
  const beacon = new File(loaded.directory, BEACON_FILE);
  wanted = {
    props: { startedAt: toPhoneTime(startedAt), endsAt: toPhoneTime(expiresAt), beacon: beacon.uri },
    started: false,
  };
  await showLiveActivity();
}

/**
 * Starts the activity the session should have, unless iOS already has. iOS starts Live Activities
 * only with Yap on screen, so one it refused is tried again from here when Yap is back there.
 */
export async function showLiveActivity() {
  const loaded = liveActivities();
  const mine = wanted;
  if (!loaded || !mine || mine.started) return;
  try {
    // The Live Beacon is drawn from an image file. The widget extension can only read files in the
    // shared directory, so the mark is copied there first.
    const mark = await Asset.fromModule(require('@/assets/images/notification-icon.png')).downloadAsync();
    if (!mark.localUri) throw new Error('The Live Beacon image is missing.');
    await new File(mark.localUri).copy(new File(loaded.directory, BEACON_FILE), { overwrite: true });
    if (wanted !== mine || mine.started) return; // ended, or started, while the image was being copied
    loaded.activities.start(mine.props, GO_LIVE_URL, staleDate(mine.props));
    mine.started = true;
  } catch {
    // Live Activities are off for Yap, or the system refused. The blue location pill still shows.
  }
}

/** After a check-in: the activity stays fresh for another 5 minutes. */
export async function renewLiveActivity() {
  const activities = liveActivities()?.activities;
  const props = wanted?.started ? wanted.props : null;
  if (!activities || !props) return;
  await Promise.all(
    activities.getInstances().map((activity) => activity.update(props, staleDate(props)).catch(() => undefined)),
  );
}
