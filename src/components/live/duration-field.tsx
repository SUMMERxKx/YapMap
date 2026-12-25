// How long to stay live, in Live preferences and the last step of profile setup: one short row
// with the label, a small box where the minutes are typed, and "min". Any whole number of minutes
// from 5 to 60. The range shows under the row and turns into a red message when what was typed
// can't be used. The screens never save a length outside the range (see readLiveMinutes).

import { useContext, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { LIVE_MINUTES } from '@/data/constants';
import { readLiveMinutes } from '@/lib/live-duration';
import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { FieldLabel } from '@/components/ui/form-section';
import { KeyboardFieldContext } from '@/components/ui/screen';
import { fieldBorder } from '@/components/ui/text-field';

type Props = {
  value: string; // the minutes as typed
  onChange: (value: string) => void;
};

const RANGE = `${LIVE_MINUTES.min} to ${LIVE_MINUTES.max} minutes`;
const PROBLEM = `Enter whole minutes from ${LIVE_MINUTES.min} to ${LIVE_MINUTES.max}.`;

export function DurationField({ value, onChange }: Props) {
  const { colors, layout, radius, size, spacing, type } = useTheme();
  const [focused, setFocused] = useState(false);
  const field = useRef<ComponentRef<typeof View>>(null);
  const revealField = useContext(KeyboardFieldContext);

  // While typing, an empty box or one digit may still become a good length ("4" on the way to
  // "45"), so that is only flagged once the box is left. Anything else that can't be used is
  // flagged straight away.
  const usable = readLiveMinutes(value) !== null;
  const stillTyping = focused && /^\d?$/.test(value.trim());
  const hasError = !usable && !stillTyping;
  const { borderColor, borderWidth, borderInset } = fieldBorder(colors, focused, hasError);

  return (
    <View ref={field} collapsable={false} style={{ gap: spacing.xs }}>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <View style={styles.label}>
          <FieldLabel label="Duration" />
        </View>
        <TextInput
          value={value}
          onChangeText={onChange}
          inputMode="numeric"
          maxLength={3}
          selectTextOnFocus
          returnKeyType="done"
          accessibilityLabel="Duration in minutes"
          accessibilityHint={hasError ? PROBLEM : `From ${RANGE}.`}
          onFocus={() => {
            setFocused(true);
            revealField?.(field.current);
          }}
          onBlur={() => {
            setFocused(false);
            revealField?.(null);
          }}
          maxFontSizeMultiplier={1.8}
          style={[
            styles.input,
            {
              width: size.numberField,
              height: layout.touchTarget,
              paddingHorizontal: spacing.sm - borderInset,
              fontSize: type.bodyStrong.fontSize,
              fontWeight: type.bodyStrong.fontWeight,
              color: colors.textPrimary,
              backgroundColor: colors.surface,
              borderColor,
              borderWidth,
              borderRadius: radius.md,
            },
          ]}
        />
        {/* The label already says minutes to screen readers. */}
        <AppText variant="bodyMedium" color="textSecondary" aria-hidden>
          min
        </AppText>
      </View>
      <AppText
        variant="caption"
        color={hasError ? 'destructive' : 'textSecondary'}
        accessibilityLiveRegion={hasError ? 'polite' : 'none'}
        style={styles.note}>
        {hasError ? PROBLEM : RANGE}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1 },
  input: { textAlign: 'center', paddingVertical: 0, fontVariant: ['tabular-nums'] },
  note: { textAlign: 'right' },
});
