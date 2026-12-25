// How long to stay live, in Live preferences and the last step of profile setup: a slider of
// 5 to 60 minutes in 5-minute steps, with the chosen length beside the label (updating as the
// thumb moves) and the two ends of the range under it. The same slider as the events distance
// on the Map tab.
//
// Screen readers meet one adjustable control, "Duration, 30 minutes", and swipe up or down to
// move exactly 5 minutes. The slider inside is hidden from them, since phones step a slider by a
// share of its range rather than by our step.

import Slider from '@react-native-community/slider';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';

import { LIVE_MINUTES } from '@/data/constants';
import { clampLiveMinutes } from '@/lib/live-duration';
import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { FieldLabel } from '@/components/ui/form-section';

type Props = { value: number; onChange: (value: number) => void };

const HINT = `From ${LIVE_MINUTES.min} to ${LIVE_MINUTES.max} minutes, in ${LIVE_MINUTES.step}-minute steps.`;

export function DurationPicker({ value, onChange }: Props) {
  const { colors, layout, spacing } = useTheme();
  // A saved length off the steps (such as an older 120) shows as the nearest one.
  const minutes = clampLiveMinutes(value);

  const change = (next: number) => {
    const stepped = clampLiveMinutes(next);
    if (stepped !== minutes) onChange(stepped);
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') change(minutes + LIVE_MINUTES.step);
    if (event.nativeEvent.actionName === 'decrement') change(minutes - LIVE_MINUTES.step);
  };

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Duration"
      // The aria form also reaches the web, and on phones it is the same accessibility value.
      aria-valuetext={`${minutes} minutes`}
      accessibilityHint={HINT}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
      style={{ gap: spacing.xxs }}>
      <View style={styles.row}>
        <FieldLabel label="Duration" />
        <AppText variant="bodyStrong" color="greenText" style={styles.digits}>
          {minutes} min
        </AppText>
      </View>
      <Slider
        minimumValue={LIVE_MINUTES.min}
        maximumValue={LIVE_MINUTES.max}
        step={LIVE_MINUTES.step}
        value={minutes}
        onValueChange={change}
        tapToSeek
        minimumTrackTintColor={colors.green}
        // The input outline colour, so the whole range stays visible in dark as well as light.
        maximumTrackTintColor={colors.inputBorder}
        thumbTintColor={colors.green}
        aria-hidden
        style={{ height: layout.touchTarget }}
      />
      <View style={styles.row}>
        <AppText variant="caption" color="textSecondary">
          {LIVE_MINUTES.min} min
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {LIVE_MINUTES.max} min
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  digits: { fontVariant: ['tabular-nums'] },
});
