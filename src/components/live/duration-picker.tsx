// How long to stay live, in Live preferences: any length from 15 minutes to 12 hours, set with
// an hours stepper and a 5-minute stepper under a large readout of the chosen length.

import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';

import { LIVE_MINUTES } from '@/data/constants';
import { clampLiveMinutes, formatLiveDuration, speakLiveDuration } from '@/lib/live-duration';
import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { AnimatedPressable, usePressFeedback } from '@/components/ui/press-feedback';

type Props = { value: number; onChange: (value: number) => void };

const RANGE_TEXT = `${formatLiveDuration(LIVE_MINUTES.min)} to ${LIVE_MINUTES.max / 60} hours`;

export function DurationPicker({ value, onChange }: Props) {
  const { colors, radius, spacing } = useTheme();
  const minutes = clampLiveMinutes(value);
  const hours = Math.floor(minutes / 60);
  const extraMinutes = minutes % 60;

  // Steps that would pass an end stop at it, so 11 h 30 min + 1 hour reads 12 h.
  const change = (by: number) => {
    const next = clampLiveMinutes(minutes + by);
    if (next === minutes) return;
    Haptics.selectionAsync();
    onChange(next);
  };
  const atMin = minutes <= LIVE_MINUTES.min;
  const atMax = minutes >= LIVE_MINUTES.max;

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
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Duration"
        accessibilityValue={{ text: speakLiveDuration(minutes) }}
        accessibilityHint={`From ${RANGE_TEXT}, in 5-minute steps.`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAccessibilityAction}
        style={[styles.readout, { gap: spacing.xxs }]}>
        <AppText variant="title" style={styles.digits}>
          {formatLiveDuration(minutes)}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {RANGE_TEXT}
        </AppText>
      </View>
      <View style={[styles.steppers, { gap: spacing.md }]}>
        <Stepper
          label="Hours"
          shown={String(hours)}
          lessLabel="One hour less"
          moreLabel="One hour more"
          onLess={() => change(-60)}
          onMore={() => change(60)}
          lessDisabled={atMin}
          moreDisabled={atMax}
        />
        <Stepper
          label="Minutes"
          shown={String(extraMinutes).padStart(2, '0')}
          lessLabel="5 minutes less"
          moreLabel="5 minutes more"
          onLess={() => change(-LIVE_MINUTES.step)}
          onMore={() => change(LIVE_MINUTES.step)}
          lessDisabled={atMin}
          moreDisabled={atMax}
        />
      </View>
    </View>
  );
}

type StepperProps = {
  label: string;
  shown: string;
  lessLabel: string;
  moreLabel: string;
  onLess: () => void;
  onMore: () => void;
  lessDisabled: boolean;
  moreDisabled: boolean;
};

function Stepper({ label, shown, lessLabel, moreLabel, onLess, onMore, lessDisabled, moreDisabled }: StepperProps) {
  const { spacing } = useTheme();
  return (
    <View style={[styles.stepper, { gap: spacing.xs }]}>
      <AppText variant="caption" color="textSecondary" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </AppText>
      <View style={[styles.stepperRow, { gap: spacing.sm }]}>
        <StepButton icon="remove" label={lessLabel} onPress={onLess} disabled={lessDisabled} />
        <AppText
          variant="heading"
          style={[styles.digits, styles.stepperValue]}
          importantForAccessibility="no"
          accessibilityElementsHidden>
          {shown}
        </AppText>
        <StepButton icon="add" label={moreLabel} onPress={onMore} disabled={moreDisabled} />
      </View>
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
  box: { borderWidth: 1.5 },
  readout: { alignItems: 'center' },
  digits: { fontVariant: ['tabular-nums'] },
  steppers: { flexDirection: 'row' },
  stepper: { flex: 1, alignItems: 'center' },
  stepperRow: { flexDirection: 'row', alignItems: 'center' },
  stepperValue: { minWidth: 32, textAlign: 'center' },
  stepButton: { alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
});
