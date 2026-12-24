import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/theme';

type Props = {
  live: boolean;
  timeLeft?: string; // e.g. "47 min left"
};

/** The one-line status above the Yap button: offline, or live with the time left. */
export function LiveStatusPill({ live, timeLeft }: Props) {
  const { colors, radius, size, spacing } = useTheme();

  let dot = colors.green;
  let textColor = colors.textSecondary;
  let text = 'Offline · Tap to go live';
  if (live) {
    dot = colors.live;
    textColor = colors.liveText;
    text = timeLeft ? `You are live nearby · ${timeLeft}` : 'You are live nearby';
  }

  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={text}
      style={[
        styles.pill,
        {
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.xs,
          borderRadius: radius.pill,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}>
      <View style={{ width: size.statusDot, height: size.statusDot, borderRadius: size.statusDot / 2, backgroundColor: dot }} />
      <AppText variant="labelMedium" numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ color: textColor }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, maxWidth: '100%' },
});
