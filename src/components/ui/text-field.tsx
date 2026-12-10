// Labelled text input with focus/error borders, an optional character counter and an
// optional accessory inside the input on the right (e.g. a show/hide password button).
//
// A single-line field is a fixed-height box: it never grows, shrinks or shifts while typing.
// Long text (an email, say) stays on one line and scrolls sideways inside the box.

import { useContext, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { FieldLabel } from '@/components/ui/form-section';
import { KeyboardFieldContext } from '@/components/ui/screen';

type Props = Omit<TextInputProps, 'style'> & {
  ref?: Ref<TextInputInstance>;
  label: string;
  required?: boolean;
  error?: string | null;
  note?: ReactNode; // shown under the field and kept in view with it while typing
  showCounter?: boolean;
  accessory?: ReactNode;
};

export function TextField({ label, required, error, note, showCounter, accessory, maxLength, value, ...rest }: Props) {
  const { colors, layout, radius, spacing, type } = useTheme();
  const [focused, setFocused] = useState(false);
  const field = useRef<ComponentRef<typeof View>>(null);
  const revealField = useContext(KeyboardFieldContext);
  const hasError = Boolean(error);

  // An error wins over focus, so the red border stays while the user fixes it.
  let borderColor = colors.inputBorder;
  if (hasError) {
    borderColor = colors.destructive;
  } else if (focused) {
    borderColor = colors.green;
  }

  let borderWidth = 1;
  if (focused || hasError) {
    borderWidth = 2;
  }
  // The thicker border eats into the padding, so the text doesn't move when focus changes.
  const borderInset = borderWidth - 1;

  // Leave room on the right so typed text never runs under the accessory.
  let paddingRight: number = spacing.lg - borderInset;
  if (accessory) {
    paddingRight = layout.touchTarget + spacing.sm - borderInset;
  }

  // A single-line field has a fixed height and no line height: on iOS a line height taller
  // than the font clips the glyphs and lets the box grow from 52 to 56 points on the first
  // keystroke (the empty placeholder is measured without it). Multiline fields are taller,
  // grow with their text and start typing at the top.
  let sizeStyle: TextStyle = {
    fontSize: type.body.fontSize,
    fontWeight: type.body.fontWeight,
    height: layout.controlHeight,
    paddingVertical: 0,
    textAlignVertical: 'center',
  };
  if (rest.multiline) {
    sizeStyle = { ...type.body, minHeight: 104, paddingVertical: 14, textAlignVertical: 'top' };
  }

  const length = value?.length ?? 0;
  const showCounterText = Boolean(showCounter) && Boolean(maxLength);

  return (
    <View
      ref={field}
      collapsable={false}
      onLayout={() => {
        if (focused) revealField?.(field.current);
      }}
      style={{ gap: spacing.sm }}
    >
      <View style={styles.labelRow}>
        <FieldLabel label={label} required={required} />
        {showCounterText && (
          <AppText
            variant="caption"
            color="textSecondary"
            accessibilityLabel={`${length} of ${maxLength} characters`}
            style={styles.counter}
          >
            {length}/{maxLength}
          </AppText>
        )}
      </View>
      <View>
        <TextInput
          {...rest}
          value={value}
          maxLength={maxLength}
          accessibilityLabel={label}
          placeholderTextColor={colors.textSecondary}
          onFocus={(e) => {
            setFocused(true);
            revealField?.(field.current);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            revealField?.(null);
            rest.onBlur?.(e);
          }}
          maxFontSizeMultiplier={rest.maxFontSizeMultiplier ?? 1.8}
          style={[
            sizeStyle,
            {
              paddingLeft: spacing.lg - borderInset,
              color: colors.textPrimary,
              backgroundColor: colors.surface,
              borderColor,
              borderWidth,
              borderRadius: radius.md,
              paddingRight,
            },
          ]}
        />
        {Boolean(accessory) && <View style={styles.accessory}>{accessory}</View>}
      </View>
      {hasError && (
        <AppText variant="caption" color="destructive" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      )}
      {note}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  counter: { fontVariant: ['tabular-nums'] },
  accessory: { position: 'absolute', right: 4, top: 0, bottom: 0, justifyContent: 'center' },
});
