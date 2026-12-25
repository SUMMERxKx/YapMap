// Labelled text input with focus/error borders, an optional character counter and an
// optional accessory inside the input on the right (e.g. a show/hide password button).
//
// A single-line field is a fixed-height box: it never grows, shrinks or shifts while typing.
// Long text (an email, say) stays on one line and scrolls sideways inside the box.
// A multiline field is fixed too: longer text scrolls up and down inside it.

import { useContext, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native';

import { useTheme, type Colors } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { FieldLabel } from '@/components/ui/form-section';
import { KeyboardFieldContext } from '@/components/ui/screen';

const MULTILINE_LINES = 4;
const MULTILINE_PADDING = 14;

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
  const { borderColor, borderWidth, borderInset } = fieldBorder(colors, focused, hasError);

  // Leave room on the right so typed text never runs under the accessory.
  let paddingRight: number = spacing.lg - borderInset;
  if (accessory) {
    paddingRight = layout.touchTarget + spacing.sm - borderInset;
  }

  // A single-line field has a fixed height and no line height: on iOS a line height taller
  // than the font clips the glyphs and lets the box grow from 52 to 56 points on the first
  // keystroke (the empty placeholder is measured without it). Multiline fields are taller
  // and start typing at the top, but are just as fixed: four lines tall, and longer text
  // scrolls inside the box instead of growing it and pushing the screen around.
  let sizeStyle: TextStyle = {
    fontSize: type.body.fontSize,
    fontWeight: type.body.fontWeight,
    height: layout.controlHeight,
    paddingVertical: 0,
    textAlignVertical: 'center',
  };
  if (rest.multiline) {
    sizeStyle = {
      ...type.body,
      height: MULTILINE_LINES * type.body.lineHeight + 2 * MULTILINE_PADDING,
      paddingVertical: MULTILINE_PADDING - borderInset,
      textAlignVertical: 'top',
    };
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

/**
 * The outline of a text input, shared by every field so they all look alike: green and thicker
 * while typing, red while there is an error. An error wins over focus, so the red stays while
 * the user fixes it. The thicker border eats into the padding by `borderInset`, so the text
 * doesn't move when focus changes.
 */
export function fieldBorder(colors: Colors, focused: boolean, hasError: boolean) {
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
  return { borderColor, borderWidth, borderInset: borderWidth - 1 };
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  counter: { fontVariant: ['tabular-nums'] },
  accessory: { position: 'absolute', right: 4, top: 0, bottom: 0, justifyContent: 'center' },
});
