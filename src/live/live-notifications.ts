// Local notifications while live with Yap in the background: a say-hi waiting for an answer, and
// the live time running out. They come from the running app itself, so no push server is
// involved. They also work in Expo Go.

import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Alert, Platform } from 'react-native';

import { formatTimeOfDay } from '@/lib/format-time';
import { toPhoneTime } from '@/lib/server-clock';

// Android channels, as people see them in the phone's notification settings.
const SAY_HI_CHANNEL = 'say-hi';
const LIVE_CHANNEL = 'live';

let setUp: Promise<void> | null = null;

/** Creates the Android channels once. Android shows no permission prompt before a channel exists. */
function setUpNotifications() {
  setUp ??= (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(SAY_HI_CHANNEL, {
      name: 'Say hi',
      description: 'Someone nearby said hi while Yap was in the background.',
      importance: AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync(LIVE_CHANNEL, {
      name: 'Live',
      description: 'Your live time ran out while Yap was in the background.',
      importance: AndroidImportance.LOW,
    });
  })().catch(() => {
    setUp = null; // try again next time
  });
  return setUp;
}

function explain() {
  return new Promise<void>((resolve) => {
    Alert.alert(
      'Stay in the loop',
      "So you can see you're live and hear when someone says hi, Yap will ask to send you notifications.",
      [{ text: 'Continue', onPress: () => resolve() }],
      { cancelable: true, onDismiss: () => resolve() },
    );
  });
}

/**
 * Asks for notifications the first time someone goes live: one short explanation, then the
 * system prompt. Never asks again once they have answered, and never stops them going live.
 */
export async function askForNotificationsOnce() {
  try {
    await setUpNotifications();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || current.status !== 'undetermined' || !current.canAskAgain) return;
    await explain();
    await Notifications.requestPermissionsAsync();
  } catch {
    // Notifications aren't available here. Going live doesn't depend on them.
  }
}

async function post(content: Notifications.NotificationContentInput, channelId: string) {
  try {
    await setUpNotifications();
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: Platform.OS === 'android' ? { channelId } : null,
    });
  } catch {
    // Notifications are off. The app shows the same thing when it is opened.
  }
}

/**
 * Someone said hi while Yap was in the background. The request runs out at `expiresAt` (the
 * server's clock). Tapping it opens Yap on the request.
 */
export function notifySaidHi(firstName: string, expiresAt: number) {
  return post(
    {
      title: `${firstName} said hi`,
      body: `Open Yap to answer by ${formatTimeOfDay(toPhoneTime(expiresAt))}.`,
      interruptionLevel: 'active',
    },
    SAY_HI_CHANNEL,
  );
}

/** The live time ran out while Yap was in the background. A quiet one. */
export function notifyLiveEnded() {
  return post({ title: 'Your live time is up.', body: "You're no longer visible nearby.", interruptionLevel: 'passive' }, LIVE_CHANNEL);
}
