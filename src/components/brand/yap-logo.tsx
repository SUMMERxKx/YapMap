// The Yap logo in the app: the Live Beacon mark, and the mark next to the "Yap" wordmark.
// The app icons, splash and favicon are drawn from assets/brand/yap-mark.svg by
// scripts/make-icons.mjs. BEACON below is the same drawing, and scripts/tests/brand.test.cjs
// checks the two stay identical.

import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { AppText } from '@/components/ui/app-text';
import { useTheme, type TypeVariant } from '@/theme';

/** The mark on its 100 x 100 grid: two signal arcs around a spark. */
export const BEACON = {
  grid: 100,
  arcs: ['M28.8 24.7A33 33 0 0 0 28.8 75.3', 'M71.2 24.7A33 33 0 0 1 71.2 75.3'],
  arcWidth: 13,
  spark: { cx: 50, cy: 50, r: 14 },
} as const;

type MarkProps = {
  size: number;
  arcColor?: string; // defaults to the theme's beacon green
  sparkColor?: string; // defaults to the theme's accent orange
};

/** The Live Beacon on its own. Decorative: whatever sits next to it carries the name. */
export function BeaconMark({ size, arcColor, sparkColor }: MarkProps) {
  const { colors } = useTheme();
  const arc = arcColor ?? colors.beaconArc;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${BEACON.grid} ${BEACON.grid}`}
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {BEACON.arcs.map((d) => (
        <Path key={d} d={d} stroke={arc} strokeWidth={BEACON.arcWidth} strokeLinecap="round" />
      ))}
      <Circle cx={BEACON.spark.cx} cy={BEACON.spark.cy} r={BEACON.spark.r} fill={sparkColor ?? colors.accent} />
    </Svg>
  );
}

type LockupProps = {
  markSize?: number;
  variant?: TypeVariant; // the wordmark's type style
  fontSize?: number; // for a wordmark bigger than the type scale, e.g. on Welcome
  header?: boolean; // announce it as the screen's heading
};

/** The mark followed by "Yap" in green, read by screen readers as just "Yap". */
export function YapLockup({ markSize, variant = 'headline', fontSize, header }: LockupProps) {
  const { colors, size, spacing, type } = useTheme();
  const mark = markSize ?? size.logoMark;
  // A custom size keeps the type scale's tight tracking in proportion.
  const custom = fontSize
    ? { fontSize, lineHeight: Math.round(fontSize * 1.1), letterSpacing: -fontSize * 0.045 }
    : undefined;
  return (
    <View
      accessible
      accessibilityRole={header ? 'header' : 'text'}
      accessibilityLabel="Yap"
      style={[styles.row, { gap: Math.max(spacing.xs, Math.round(mark * 0.22)) }]}>
      <BeaconMark size={mark} />
      <AppText
        variant={variant}
        maxFontSizeMultiplier={1.2}
        style={[{ color: colors.green, fontWeight: type.headline.fontWeight }, custom]}>
        Yap
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
