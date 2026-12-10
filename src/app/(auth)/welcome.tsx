// Brand first, with exactly two ways to get started.
import { router } from 'expo-router';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { Mascot } from '@/components/mascot/mascot';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { GlassBackdrop } from '@/components/ui/glass-backdrop';
import { Screen } from '@/components/ui/screen';
import { useTheme } from '@/theme';

export default function Welcome() {
  const { colors, spacing } = useTheme();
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
        <AppText
          accessibilityRole="header"
          accessibilityLabel="Yap"
          maxFontSizeMultiplier={1.2}
          style={[styles.wordmark, { color: colors.green }]}
        >
          Yap
        </AppText>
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
  wordmark: { fontSize: 72, lineHeight: 80, fontWeight: '800', letterSpacing: -2 },
});
