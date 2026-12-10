// How long to stay live, in Live preferences: 5 to 60 minutes in 5-minute steps, set with
// minus and plus buttons on either side of a large readout of the chosen length.

import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';

import { LIVE_MINUTES } from '@/data/constants';
import { clampLiveMinutes } from '@/lib/live-duration';
import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { AnimatedPressable, usePressFeedback } from '@/components/ui/press-feedback';

type Props = { value: number; onChange: (value: number) => void };

const RANGE_TEXT = `${LIVE_MINUTES.min} to ${LIVE_MINUTES.max} minutes`;

export function DurationPicker({ value, onChange }: Props) {
  const { colors, radius, spacing } = useTheme();
  const minutes = clampLiveMinutes(value);

  const change = (by: number) => {
    const next = clampLiveMinutes(minutes + by);
    if (next === minutes) return;
    Haptics.selectionAsync();
    onChange(next);
  };

  // Screen readers swipe up or down on the readout to change it 5 minutes at a time.
  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') change(LIVE_MINUTES.step);
    if (event.nativeEvent.actionName === 'decrement') change(-LIVE_MINUTES.step);
  };

  return (
    <View
      style={[
        styles.box,
        { borderRadius: radius.md, borderColor: colors.inputBorder, backgroundColor: colors.surface, padding: spacing.lg, gap: spacing.md },
      ]}>
      <StepButton
        icon="remove"
        label="5 minutes less"
        onPress={() => change(-LIVE_MINUTES.step)}
        disabled={minutes <= LIVE_MINUTES.min}
      />
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Duration"
        accessibilityValue={{ text: `${minutes} minutes` }}
        accessibilityHint={`From ${RANGE_TEXT}, in 5-minute steps.`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAccessibilityAction}
        style={[styles.readout, { gap: spacing.xxs }]}>
        <AppText variant="title" style={styles.digits}>
          {minutes} min
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {RANGE_TEXT}
        </AppText>
      </View>
      <StepButton
        icon="add"
        label="5 minutes more"
        onPress={() => change(LIVE_MINUTES.step)}
        disabled={minutes >= LIVE_MINUTES.max}
      />
    </View>
  );
}

type StepButtonProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled: boolean;
};

function StepButton({ icon, label, onPress, disabled }: StepButtonProps) {
  const { colors, layout, size } = useTheme();
  const press = usePressFeedback(colors.surfaceMuted, colors.border);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      hitSlop={4}
      style={[
        styles.stepButton,
        { width: layout.touchTarget, height: layout.touchTarget, borderRadius: layout.touchTarget / 2 },
        press.style,
        disabled && styles.disabled,
      ]}>
      <Ionicons name={icon} size={size.iconLarge} color={colors.textPrimary} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1.5, flexDirection: 'row', alignItems: 'center' },
  readout: { flex: 1, alignItems: 'center' },
  digits: { fontVariant: ['tabular-nums'] },
  stepButton: { alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
});
