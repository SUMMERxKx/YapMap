import { router } from 'expo-router';
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActiveChatBar } from '@/components/chat/active-chat-bar';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/app-text';
import { GlassBackdrop } from '@/components/ui/glass-backdrop';
import { HeroButton } from '@/components/live/hero-button';
import { InfoNote } from '@/components/ui/info-note';
import { useForegroundLocation } from '@/hooks/use-foreground-location';
import { errorMessage } from '@/lib/error-message';
import { useCountdown } from '@/hooks/use-countdown';
import { formatMinutesLeft } from '@/lib/format-time';
import { dismissExpired, goGreen, goOffline, useStore } from '@/state/store';
import { useTheme } from '@/theme';

/** Go live: just the button. Green YAP to go live, red while live, tap again to get off. */
export default function GoLive() {
  const { colors, layout, spacing } = useTheme();
  const availability = useStore((state) => state.availability);
  const expired = useStore((state) => state.availabilityExpired);
  const offlinePending = useStore((state) => state.offlinePending);
  const preferences = useStore((state) => state.livePreferences);
  const location = useForegroundLocation();
  const left = useCountdown(availability?.expiresAt);
  const live = availability !== null;

  let backdropTint: 'live' | 'green' = 'green';
  if (live) {
    backdropTint = 'live';
  }

  const onHeroPress = async () => {
    if (live) {
      await goOffline('done');
      return;
    }
    const result = await location.request();
    if (!result.ok) return;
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
      <GlassBackdrop tint={backdropTint} />
      <View style={[styles.header, { paddingHorizontal: layout.screenPadding }]}>
        <AppText variant="heading" style={{ color: colors.green, fontWeight: '800' }}>
          Yap
        </AppText>
      </View>

      <View style={{ paddingHorizontal: layout.screenPadding }}>
        <ActiveChatBar />
      </View>

      {offlinePending && !live && (
        <View style={{ paddingHorizontal: layout.screenPadding }}>
          <InfoNote icon="cloud-offline-outline" title="Almost offline.">
            We'll finish taking you offline as soon as you're back online.
          </InfoNote>
        </View>
      )}

      {expired && !live && (
        <View style={{ paddingHorizontal: layout.screenPadding }}>
          <InfoNote icon="time-outline" title="Your time's up." onDismiss={dismissExpired}>
            You're no longer visible. Tap YAP whenever you want to go live again.
          </InfoNote>
        </View>
      )}

      <ScrollView style={styles.flex} contentContainerStyle={[styles.center, { padding: spacing.xxl, gap: spacing.lg }]}>
        <HeroButton live={live} timeLeft={formatMinutesLeft(left)} onPress={onHeroPress} />
        {live && (
          <>
            {!!availability.note && (
              <AppText color="textSecondary" align="center" numberOfLines={2}>
                {availability.note}
              </AppText>
            )}
            <AppText variant="caption" color="textSecondary" align="center" style={{ maxWidth: 280 }}>
              Keep Yap open to get requests. Your screen stays on while you're live.
            </AppText>
          </>
        )}
        {location.denied && !live && (
          <View style={{ alignSelf: 'stretch' }}>
            <InfoNote tone="warning" icon="location-outline" title="Location is off.">
              Yap uses your location while the app is open to find people live near you and show nearby events.
              You can turn it on in Settings.
            </InfoNote>
            <Button label="Open Settings" icon="settings-outline" onPress={() => Linking.openSettings()} />
          </View>
        )}
      </ScrollView>
      {live && (
        <View style={{ paddingHorizontal: layout.screenPadding, paddingBottom: spacing.lg }}>
          <Button label="Live preferences" variant="ghost" icon="options-outline" onPress={() => router.push('/live-preferences')} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
});
