import { router } from 'expo-router';
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { YapLockup } from '@/components/brand/yap-logo';
import { ActiveChatBar } from '@/components/chat/active-chat-bar';
import { HeroButton } from '@/components/live/hero-button';
import { LiveStatusPill } from '@/components/live/live-status-pill';
import { AmbientRipples } from '@/components/ui/ambient-ripples';
import { AppText } from '@/components/ui/app-text';
import { Button, IconButton } from '@/components/ui/button';
import { InfoNote } from '@/components/ui/info-note';
import { useForegroundLocation } from '@/hooks/use-foreground-location';
import { useNotificationsAllowed } from '@/hooks/use-notifications-allowed';
import { errorMessage } from '@/lib/error-message';
import { useCountdown } from '@/hooks/use-countdown';
import { formatMinutesLeft } from '@/lib/format-time';
import { askForNotificationsOnce } from '@/live/live-notifications';
import { dismissExpired, goGreen, goOffline, useStore } from '@/state/store';
import { useTheme } from '@/theme';

/** Go live: just the button. Green YAP to go live, red LIVE while live, tap it again to stop. */
export default function GoLive() {
  const { colors, layout, spacing } = useTheme();
  const availability = useStore((state) => state.availability);
  const expired = useStore((state) => state.availabilityExpired);
  const offlinePending = useStore((state) => state.offlinePending);
  const preferences = useStore((state) => state.livePreferences);
  const liveLocation = useStore((state) => state.liveLocation);
  const notificationsAllowed = useNotificationsAllowed();
  const location = useForegroundLocation();
  const left = useCountdown(availability?.expiresAt);
  const live = availability !== null;
  const timeLeft = formatMinutesLeft(left);

  const onHeroPress = async () => {
    if (live) {
      await goOffline('done');
      return;
    }
    const result = await location.request();
    if (!result.ok) return;
    // The first time only: notifications show that you're live and when someone says hi.
    await askForNotificationsOnce();
    try {
      await goGreen({
        ...preferences,
        latitude: result.latitude,
        longitude: result.longitude,
        accuracy: result.accuracy,
      });
    } catch (error) {
      Alert.alert('Could not go live', errorMessage(error, 'Try again.'), [
        { text: 'OK', style: 'cancel' },
        { text: 'Edit live preferences', onPress: () => router.push('/live-preferences') },
      ]);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: colors.background }]}>
      <AmbientRipples />
      {/* The YAP button sits at one fixed point: the centre of the screen between the status
          bar and the tab bar. The header, the notes and the status pill share the top half, the
          rest gets the bottom half (each scrolling if it doesn't fit), so going live, the
          spinner and notes coming and going never move it. */}
      <View style={styles.flex}>
        <View style={styles.flex}>
          {/* Same top space and height as the Profile tab's header, so the two line up. */}
          <View
            style={[
              styles.header,
              { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, minHeight: layout.topBarHeight + spacing.lg },
            ]}>
            <YapLockup header />
            <IconButton
              icon="settings-outline"
              label="Settings"
              variant="outlined"
              onPress={() => router.push('/settings')}
            />
          </View>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={{ paddingHorizontal: layout.screenPadding, gap: spacing.md }}>
            <ActiveChatBar />
            {offlinePending && !live && (
              <InfoNote icon="cloud-offline-outline" title="Almost offline.">
                We'll finish taking you offline as soon as you're back online.
              </InfoNote>
            )}
            {live && liveLocation === 'foreground' && (
              <InfoNote tone="warning" icon="phone-portrait-outline" title="Keep Yap open to stay visible.">
                This phone can't keep you live with Yap in the background.
              </InfoNote>
            )}
            {live && liveLocation === 'lost' && (
              <InfoNote tone="warning" icon="location-outline" title="Location stopped.">
                You're still live where Yap last saw you. Turn location back on in Settings.
              </InfoNote>
            )}
            {live && liveLocation === 'background' && notificationsAllowed === false && (
              <View style={{ gap: spacing.sm }}>
                <InfoNote icon="notifications-off-outline" title="Notifications are off.">
                  Turn them on to see that you're live and hear when someone says hi while Yap is in the background.
                </InfoNote>
                <Button label="Open Settings" variant="outline" size="small" icon="settings-outline" onPress={() => Linking.openSettings()} />
              </View>
            )}
            {expired && !live && (
              <InfoNote icon="time-outline" title="Your time's up." onDismiss={dismissExpired}>
                You're no longer visible. Tap YAP whenever you want to go live again.
              </InfoNote>
            )}
          </ScrollView>
          <View style={[styles.status, { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.xxl }]}>
            <LiveStatusPill live={live} timeLeft={timeLeft} />
          </View>
        </View>

        <View style={styles.hero}>
          <HeroButton live={live} timeLeft={timeLeft} onPress={onHeroPress} />
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.below,
            { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.xxl, gap: spacing.lg },
          ]}>
          {live && !!availability.note && (
            <AppText color="textSecondary" align="center" numberOfLines={2}>
              {availability.note}
            </AppText>
          )}
          {location.denied && !live && (
            <View style={{ alignSelf: 'stretch' }}>
              <InfoNote tone="warning" icon="location-outline" title="Location is off.">
                Yap uses your location to find people live near you and show nearby events. While you're live, it keeps
                updating your area in the background until you go offline or your time runs out. You can turn it on in
                Settings.
              </InfoNote>
              <Button label="Open Settings" icon="settings-outline" onPress={() => Linking.openSettings()} />
            </View>
          )}
          <View style={styles.bottom}>
            <Button
              label="Live preferences"
              variant="outline"
              size="small"
              icon="options-outline"
              onPress={() => router.push('/live-preferences')}
            />
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  status: { alignItems: 'center' },
  hero: { alignItems: 'center' },
  below: { flexGrow: 1, alignItems: 'center' },
  bottom: { flexGrow: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' },
});
