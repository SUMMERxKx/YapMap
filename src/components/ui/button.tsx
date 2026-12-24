// Buttons: one pill Button with variants and two sizes, and a round IconButton for icon-only actions.

import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';
import { useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { AnimatedPressable, useGuardedPress, usePressFeedback } from '@/components/ui/press-feedback';

// `link` is a text-only action (e.g. "Forgot password?") that lines up with the text around it.
// `outline` is a white pill with a thin border, e.g. Live preferences on Go live.
type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'link' | 'inverse' | 'destructive' | 'destructiveSoft';

// `compact` is the smaller button that sits inside a header or a row. `small` is a short pill
// with small text, for secondary actions under a hero (Go live, Profile).
type Size = 'regular' | 'compact' | 'small';

type Props = {
  label: string;
  // An async onPress shows the spinner until it finishes, and taps meanwhile are ignored.
  onPress: () => void | Promise<unknown>;
  variant?: Variant;
  size?: Size;
  icon?: ComponentProps<typeof Ionicons>['name'];
  loading?: boolean;
  disabled?: boolean;
  haptic?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'regular',
  icon,
  loading,
  disabled,
  haptic,
  style,
  accessibilityHint,
}: Props) {
  const { colors, layout, radius, spacing, size: sizes } = useTheme();

  // Colours for each variant: background, background while pressed, text/icon, border.
  const looks = {
    primary: { bg: colors.green, pressed: colors.greenPressed, fg: colors.onGreen, border: undefined },
    secondary: { bg: colors.surfaceMuted, pressed: colors.border, fg: colors.textPrimary, border: colors.border },
    outline: { bg: colors.surface, pressed: colors.surfaceMuted, fg: colors.textPrimary, border: colors.border },
    ghost: { bg: 'transparent', pressed: colors.surfaceMuted, fg: colors.textPrimary, border: undefined },
    link: { bg: 'transparent', pressed: 'transparent', fg: colors.greenText, border: undefined },
    // Black in light mode, white in dark mode: Apple's sign-in button guidelines.
    inverse: { bg: colors.textPrimary, pressed: colors.textSecondary, fg: colors.background, border: undefined },
    destructive: {
      bg: colors.destructive,
      pressed: colors.destructivePressed,
      fg: colors.onDestructive,
      border: undefined,
    },
    destructiveSoft: {
      bg: colors.destructiveSoft,
      pressed: colors.border,
      fg: colors.destructive,
      border: undefined,
    },
  };
  const look = looks[variant];
  const press = usePressFeedback(look.bg, look.pressed);
  const guarded = useGuardedPress(() => {
    if (haptic) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    return onPress();
  });

  const isLoading = Boolean(loading) || guarded.busy;
  const inactive = Boolean(disabled) || isLoading;

  let borderWidth = 0;
  if (variant === 'outline') {
    borderWidth = 1;
  } else if (look.border) {
    borderWidth = StyleSheet.hairlineWidth;
  }

  // A disabled button fades out; a loading one keeps full colour behind its spinner.
  let opacity = 1;
  if (inactive && !isLoading) {
    opacity = 0.5;
  }
  // A link has no background to darken, so it dims while pressed instead.
  let pressedOpacity = opacity;
  if (variant === 'link') {
    pressedOpacity = 0.6;
  }
  const pressed = press.pressed;
  const fade = useAnimatedStyle(() => ({
    opacity: opacity + (pressedOpacity - opacity) * pressed.value,
  }));

  // Regular buttons are full height; compact ones fit in a header row; links have no padding
  // so their text lines up with the text around them.
  let minHeight: number = layout.controlHeight;
  let paddingHorizontal: number = spacing.xl;
  let labelVariant: 'button' | 'bodyStrong' | 'fieldLabel' | 'labelMedium' = 'button';
  let iconSize: number = sizes.iconMedium;
  if (size === 'compact') {
    minHeight = layout.touchTarget;
    paddingHorizontal = spacing.lg;
    labelVariant = 'fieldLabel';
  }
  if (size === 'small') {
    minHeight = layout.touchTarget;
    paddingHorizontal = spacing.lg;
    labelVariant = 'labelMedium';
    iconSize = sizes.iconSmall;
  }
  if (variant === 'link') {
    minHeight = layout.touchTarget;
    paddingHorizontal = 0;
    labelVariant = 'bodyStrong';
  }

  const buttonStyle = [
    styles.base,
    {
      minHeight,
      paddingHorizontal,
      borderRadius: radius.pill,
      borderColor: look.border,
      borderWidth,
    },
    press.style,
    fade,
    style,
  ];

  let content;
  if (isLoading) {
    content = <ActivityIndicator color={look.fg} />;
  } else {
    content = (
      <View style={styles.row}>
        {icon !== undefined && <Ionicons name={icon} size={iconSize} color={look.fg} />}
        <AppText variant={labelVariant} align="center" style={[styles.label, { color: look.fg }]}>
          {label}
        </AppText>
      </View>
    );
  }

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: isLoading }}
      disabled={inactive}
      onPress={guarded.onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={buttonStyle}>
      {content}
    </AnimatedPressable>
  );
}

type IconButtonProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string; // required: icon-only buttons need a screen-reader label
  onPress: () => void;
  // `outlined` is a white circle with a thin border, for a header that floats over a backdrop.
  // `bare` has no circle until pressed, for a bar with its own background and divider.
  variant?: 'plain' | 'outlined' | 'bare';
};

export function IconButton({ icon, label, onPress, variant = 'plain' }: IconButtonProps) {
  const { colors, layout, size } = useTheme();
  let resting: string = colors.surfaceMuted;
  let pressedColor: string = colors.border;
  let outline = null;
  if (variant === 'outlined') {
    resting = colors.surface;
    pressedColor = colors.surfaceMuted;
    outline = { borderWidth: 1, borderColor: colors.border };
  } else if (variant === 'bare') {
    resting = colors.background;
    pressedColor = colors.surfaceMuted;
  }
  const press = usePressFeedback(resting, pressedColor);
  // A double tap on Back goes back one screen, not two.
  const guarded = useGuardedPress(onPress);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={guarded.onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      hitSlop={4}
      style={[
        styles.icon,
        { width: layout.touchTarget, height: layout.touchTarget, borderRadius: layout.touchTarget / 2 },
        outline,
        press.style,
      ]}>
      <Ionicons name={icon} size={size.iconLarge} color={colors.textPrimary} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { flexShrink: 1 },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
