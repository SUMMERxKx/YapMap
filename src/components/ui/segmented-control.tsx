// A pill-shaped switch between a few options: views such as Edit and Preview on Edit profile,
// or a setting such as the theme in Settings. Screen readers hear views as tabs and a setting
// as a set of radio buttons.

import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/theme';

type Props<T extends string> = {
  label: string; // what the switch chooses, for screen readers
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  kind?: 'views' | 'setting';
};

export function SegmentedControl<T extends string>({ label, options, value, onChange, kind = 'views' }: Props<T>) {
  const { colors, layout, radius, spacing } = useTheme();
  const setting = kind === 'setting';
  return (
    <View
      accessibilityRole={setting ? 'radiogroup' : 'tablist'}
      accessibilityLabel={label}
      style={[styles.track, { padding: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole={setting ? 'radio' : 'tab'}
            accessibilityLabel={option.label}
            accessibilityState={setting ? { checked: selected } : { selected }}
            onPress={() => {
              if (selected) return;
              Haptics.selectionAsync();
              onChange(option.value);
            }}
            style={[
              styles.segment,
              {
                minHeight: layout.touchTarget - spacing.sm,
                borderRadius: radius.pill,
                backgroundColor: selected ? colors.surface : 'transparent',
              },
            ]}>
            <AppText variant="labelMedium" color={selected ? 'textPrimary' : 'textSecondary'}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row' },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
