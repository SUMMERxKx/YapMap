// Pill-shaped chips: tappable ones for picking (interests, durations), read-only ones for showing.

import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from '@/components/ui/app-text';
import { AnimatedPressable, usePressFeedback } from '@/components/ui/press-feedback';

type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void; // omit for a read-only chip
  disabled?: boolean;
  role?: 'checkbox' | 'radio';
};

// Two components underneath, because only the tappable one needs the press animation hooks.
export function Chip(props: ChipProps) {
  if (!props.onPress) {
    return <ReadOnlyChip label={props.label} />;
  }
  return <ChoiceChip {...props} onPress={props.onPress} />;
}

function ReadOnlyChip({ label }: { label: string }) {
  const { colors, radius, spacing } = useTheme();
  return (
    <View
      style={[
        styles.chip,
        styles.readOnly,
        { paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
      ]}>
      <AppText variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
        {label}
      </AppText>
    </View>
  );
}

function ChoiceChip({ label, selected, onPress, disabled, role = 'checkbox' }: ChipProps & { onPress: () => void }) {
  const { colors, layout, radius, spacing } = useTheme();
  const isSelected = Boolean(selected);

  // Unselected chips are light outlined pills; a chosen one fills green with a tick.
  let backgroundColor = colors.surface;
  let pressedColor = colors.surfaceMuted;
  let borderColor = colors.inputBorder;
  let textColor = colors.textPrimary;
  if (isSelected) {
    backgroundColor = colors.green;
    pressedColor = colors.greenPressed;
    borderColor = colors.green;
    textColor = colors.onGreen;
  }
  const press = usePressFeedback(backgroundColor, pressedColor);

  // A chosen chip makes room for its tick out of its own padding, so picking or unpicking
  // never changes its width and the chips around it (and the screen below) never move.
  let paddingLeft = spacing.lg + TICK_ROOM / 2;
  let paddingRight = spacing.lg + TICK_ROOM / 2;
  if (isSelected) {
    paddingLeft = spacing.lg;
    paddingRight = spacing.lg;
  }

  let opacity = 1;
  if (disabled) {
    opacity = 0.45;
  }

  // Radio chips report "selected" to screen readers; checkbox chips report "checked".
  let accessibilityState;
  if (role === 'radio') {
    accessibilityState = { selected: isSelected, disabled };
  } else {
    accessibilityState = { checked: isSelected, disabled };
  }

  const handlePress = () => {
    Haptics.selectionAsync();
    onPress();
  };

  return (
    <AnimatedPressable
      accessibilityRole={role}
      accessibilityState={accessibilityState}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={handlePress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[
        styles.chip,
        {
          minHeight: layout.touchTarget,
          paddingLeft,
          paddingRight,
          borderRadius: radius.pill,
          borderColor,
          opacity,
        },
        press.style,
      ]}>
      {isSelected && (
        <View style={styles.tick}>
          <Ionicons name="checkmark" size={TICK_SIZE} color={colors.onGreen} />
        </View>
      )}
      <AppText variant="caption" style={{ color: textColor, fontWeight: '600' }}>
        {label}
      </AppText>
    </AnimatedPressable>
  );
}

/**
 * A small read-only pill with tighter text than Chip, e.g. interests on the Yap card. `soft`
 * is pale green with green text, `solid` is green with white text (picked interests).
 */
export function Tag({ label, tone = 'soft' }: { label: string; tone?: 'soft' | 'solid' }) {
  const { colors, radius, spacing } = useTheme();
  let backgroundColor = colors.greenSoft;
  let color = colors.greenText;
  if (tone === 'solid') {
    backgroundColor = colors.green;
    color = colors.onGreen;
  }
  return (
    <View
      style={[
        styles.tag,
        { backgroundColor, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
      ]}>
      <AppText variant="labelMedium" style={{ color }}>
        {label}
      </AppText>
    </View>
  );
}

/** A wrapping row of Tags, read as one list by screen readers. */
export function TagList({ labels, tone }: { labels: string[]; tone?: 'soft' | 'solid' }) {
  const { spacing } = useTheme();
  return (
    <View accessible accessibilityLabel={`Interests: ${labels.join(', ')}`} style={[styles.tags, { gap: spacing.sm }]}>
      {labels.map((label) => (
        <Tag key={label} label={label} tone={tone} />
      ))}
    </View>
  );
}

/** Read-only row of interest chips, e.g. on a person card. */
export function InterestList({ interests, max }: { interests: string[]; max?: number }) {
  let shown = interests;
  if (max) {
    shown = interests.slice(0, max);
  }
  const hiddenCount = interests.length - shown.length;

  return (
    <View style={styles.wrap} accessibilityLabel={`Interests: ${interests.join(', ')}`} accessible>
      {shown.map((interest) => (
        <Chip key={interest} label={interest} />
      ))}
      {hiddenCount > 0 && <Chip label={`+${hiddenCount}`} />}
    </View>
  );
}

const TICK_SIZE = 16;
const TICK_GAP = 4;
const TICK_ROOM = TICK_SIZE + TICK_GAP;

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TICK_GAP,
    borderWidth: 1.5,
  },
  tick: { width: TICK_SIZE, alignItems: 'center' },
  readOnly: { minHeight: 28, borderWidth: 0 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { justifyContent: 'center', minHeight: 24 },
  tags: { flexDirection: 'row', flexWrap: 'wrap' },
});
