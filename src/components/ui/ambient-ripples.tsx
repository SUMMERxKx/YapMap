import { StyleSheet, View, type DimensionValue } from 'react-native';

import { useTheme } from '@/theme';

// Decorative backdrop for Go live: a few large flat circles, soft green with one warm orange,
// partly off the edges of the screen. Purely cosmetic, so it never takes touches and is hidden
// from screen readers.

type Ripple = {
  size: number;
  tone: 'green' | 'warm';
  opacity: number;
  top?: DimensionValue;
  bottom?: DimensionValue;
  left?: DimensionValue;
  right?: DimensionValue;
};

const RIPPLES: Ripple[] = [
  { size: 288, tone: 'green', opacity: 0.4, top: -96, left: -96 },
  { size: 192, tone: 'green', opacity: 0.35, top: -48, left: -48 },
  { size: 288, tone: 'warm', opacity: 0.1, top: '25%', right: -112 },
  { size: 320, tone: 'green', opacity: 0.35, bottom: 64, right: -64 },
];

export function AmbientRipples() {
  const { scheme, colors } = useTheme();
  // The dark soft green is much stronger against espresso, so every ripple is fainter there.
  let strength = 1;
  if (scheme === 'dark') {
    strength = 0.5;
  }

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.clip]}>
      {RIPPLES.map(({ size, tone, opacity, ...position }, index) => (
        <View
          key={index}
          style={[
            styles.ripple,
            position,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: tone === 'warm' ? colors.accent : colors.greenSoft,
              opacity: opacity * strength,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  ripple: { position: 'absolute' },
});
