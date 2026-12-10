import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { useGuardedPress } from '@/components/ui/press-feedback';

type Props = {
  onPress: () => void | Promise<void>;
  live?: boolean; // shows LIVE and the time left; tapping again gets you off
  timeLeft?: string; // e.g. "47 min left"
  size?: number;
};

/**
 * The one main action. Green "YAP" means you're not live and a tap goes live; red means you're
 * live, showing LIVE and the time left, and a tap stops. It turns back to green the moment the
 * session ends, however it ends. It is a fixed size in every state, including the spinner while
 * a tap is pending, so it never moves.
 */
export function HeroButton({ onPress, live = false, timeLeft, size = 230 }: Props) {
  const { colors, elevation } = useTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    // The ring pulses faster while you're live.
    let pulseDuration = 2400;
    if (live) {
      pulseDuration = 1600;
    }
    pulse.value = 0;
    pulse.value = withRepeat(
      withTiming(1, { duration: pulseDuration, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [pulse, reduceMotion, live]);

  const ring = useAnimatedStyle(() => ({
    opacity: 0.35 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 0.22 }],
  }));

  let fill = colors.green;
  let textColor = colors.onGreen;
  let accessibilityLabel = 'Go live';
  let accessibilityHint = 'Start a live session using your saved preferences';
  let hapticStyle = Haptics.ImpactFeedbackStyle.Heavy;
  if (live) {
    fill = colors.destructive;
    textColor = colors.onDestructive;
    accessibilityLabel = 'Stop being live';
    accessibilityHint = `You're live, ${timeLeft ?? ''}. Stops showing you to people nearby`;
    hapticStyle = Haptics.ImpactFeedbackStyle.Light;
  }

  let content;
  if (live) {
    content = (
      <>
        <AppText style={[styles.word, { color: textColor, fontSize: 48, lineHeight: 54 }]} maxFontSizeMultiplier={1.2}>
          LIVE
        </AppText>
        <AppText variant="bodyStrong" style={{ color: textColor }} maxFontSizeMultiplier={1.3}>
          {timeLeft}
        </AppText>
        <AppText variant="caption" style={{ color: textColor }} maxFontSizeMultiplier={1.3}>
          Tap to get off
        </AppText>
      </>
    );
  } else {
    content = (
      <AppText style={[styles.word, { color: textColor }]} maxFontSizeMultiplier={1.2}>
        YAP
      </AppText>
    );
  }

  // Ignore repeated taps while location or the session request is still pending.
  const guarded = useGuardedPress(() => {
    Haptics.impactAsync(hapticStyle);
    return onPress();
  });

  const buttonStyle = ({ pressed }: { pressed: boolean }) => {
    let scale = 1;
    if (pressed) {
      scale = 0.97;
    }
    return [styles.button, { borderRadius: size / 2, transform: [{ scale }] }, pressed && styles.pressed];
  };

  return (
    <View style={[styles.wrap, { width: size * 1.3, height: size * 1.3 }]}>
      {!reduceMotion && (
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill }, ring]}
        />
      )}
      <View style={[elevation.floating, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled: guarded.busy, busy: guarded.busy }}
          disabled={guarded.busy}
          onPress={guarded.onPress}
          style={buttonStyle}>
          {guarded.busy ? <ActivityIndicator color={textColor} size="large" /> : content}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute' },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 24 },
  pressed: { backgroundColor: 'rgba(0, 0, 0, 0.12)' },
  // Letter spacing also lands after the last letter; the matching left padding keeps the word centred.
  word: { fontSize: 64, lineHeight: 72, fontWeight: '900', letterSpacing: 2, paddingLeft: 2 },
});
