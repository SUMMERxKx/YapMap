// Brand first, with exactly two ways to get started.
import { router } from 'expo-router';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { YapLockup } from '@/components/brand/yap-logo';
import { Mascot } from '@/components/mascot/mascot';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { GlassBackdrop } from '@/components/ui/glass-backdrop';
import { Screen } from '@/components/ui/screen';
import { useTheme } from '@/theme';

// The logo's wordmark size on Welcome, bigger than anything in the type scale.
const WORDMARK_SIZE = 72;

export default function Welcome() {
  const { spacing } = useTheme();
  const { height } = useWindowDimensions();
  return (
    <Screen
      backdrop={<GlassBackdrop />}
      footer={
        <>
          <Button label="Create account" onPress={() => router.push('/sign-up')} />
          <Button label="Sign in" variant="secondary" onPress={() => router.push('/sign-in')} />
        </>
      }
    >
      <View style={[styles.hero, { gap: spacing.md }]}>
        <Mascot pose="happy" size={height < 650 ? 96 : 160} />
        <YapLockup header markSize={WORDMARK_SIZE * 1.1} fontSize={WORDMARK_SIZE} />
        <AppText variant="heading" align="center">
          A little hello. A real connection.
        </AppText>
        <AppText color="textSecondary" align="center">
          Meet people who are up for a chat, right where you are.
        </AppText>
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
