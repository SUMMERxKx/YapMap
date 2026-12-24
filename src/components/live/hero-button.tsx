import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { useGuardedPress } from '@/components/ui/press-feedback';

type Props = {
  onPress: () => void | Promise<void>;
  live?: boolean; // red with LIVE; tapping again gets you off
  timeLeft?: string; // e.g. "47 min left", read to screen readers while live
};

const RINGS = [0, 1, 2];

/** One radar ring: grows out from behind the button and fades, over and over. */
function RadarRing({ index, color }: { index: number; color: string }) {
  const { motion, size } = useTheme();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      index * motion.radarStaggerMs,
      withRepeat(
        withTiming(1, { duration: motion.radarCycleMs, easing: Easing.bezier(0.22, 1, 0.36, 1) }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(progress);
  }, [index, motion.radarCycleMs, motion.radarStaggerMs, progress]);

  const from = motion.radarScaleFrom;
  const to = motion.radarScaleTo;
  const peak = motion.radarOpacity;
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.7, 1], [peak, peak * 0.3, 0]),
    transform: [{ scale: interpolate(progress.value, [0, 1], [from, to]) }],
  }));

  const diameter = size.heroButton;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.layer, { width: diameter, height: diameter, borderRadius: diameter / 2, borderColor: color }, style]}
    />
  );
}

/**
 * The one main action. Green "YAP" means you're not live and a tap goes live; red "LIVE" means
 * you're live, with radar rings going out, and a tap stops. It turns back to green the moment
 * the session ends, however it ends. It is a fixed size in every state, including the spinner
 * while a tap is pending, so it never moves.
 */
export function HeroButton({ onPress, live = false, timeLeft }: Props) {
  const { colors, elevation, size, spacing } = useTheme();
  const reduceMotion = useReducedMotion();

  let fill = colors.green;
  let halo = colors.greenSoft;
  let textColor = colors.onGreen;
  let word = 'YAP';
  let hint = 'Tap to go live';
  let accessibilityLabel = 'Go live';
  let accessibilityHint = 'Start a live session using your saved preferences';
  let hapticStyle = Haptics.ImpactFeedbackStyle.Heavy;
  if (live) {
    fill = colors.live;
    halo = colors.liveSoft;
    textColor = colors.onLive;
    word = 'LIVE';
    hint = 'Tap to get off';
    accessibilityLabel = 'Stop being live';
    accessibilityHint = `You're live, ${timeLeft ?? ''}. Stops showing you to people nearby`;
    hapticStyle = Haptics.ImpactFeedbackStyle.Light;
  }

  // Ignore repeated taps while location or the session request is still pending.
  const guarded = useGuardedPress(() => {
    Haptics.impactAsync(hapticStyle);
    return onPress();
  });

  const buttonStyle = ({ pressed }: { pressed: boolean }) => {
    let scale = 1;
    if (pressed) {
      scale = 0.95;
    }
    return [styles.button, { gap: spacing.xs, transform: [{ scale }] }, pressed && styles.pressed];
  };

  const button = size.heroButton;
  const ring = size.heroRing;
  return (
    <View style={[styles.stage, { width: size.heroStage, height: size.heroStage }]}>
      {live && !reduceMotion && RINGS.map((index) => <RadarRing key={index} index={index} color={fill} />)}
      <View
        pointerEvents="none"
        style={[
          styles.layer,
          styles.halo,
          { width: size.heroHalo, height: size.heroHalo, borderRadius: size.heroHalo / 2, backgroundColor: halo },
        ]}
      />
      <View
        testID="hero-fill"
        style={[
          elevation.floating,
          {
            width: button,
            height: button,
            borderRadius: button / 2,
            backgroundColor: fill,
            borderWidth: ring,
            borderColor: colors.surface,
            overflow: 'hidden',
          },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled: guarded.busy, busy: guarded.busy }}
          disabled={guarded.busy}
          onPress={guarded.onPress}
          style={buttonStyle}>
          {guarded.busy ? (
            <ActivityIndicator color={textColor} size="large" />
          ) : (
            <>
              <Ionicons name="radio" size={size.iconLarge} color={textColor} />
              <AppText variant="heroWord" style={{ color: textColor }} maxFontSizeMultiplier={1.2}>
                {word}
              </AppText>
              <AppText variant="labelMedium" style={{ color: textColor }} maxFontSizeMultiplier={1.3}>
                {hint}
              </AppText>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute', borderWidth: 2 },
  halo: { borderWidth: 0, opacity: 0.7 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: 'rgba(0, 0, 0, 0.12)' },
});
