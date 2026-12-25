// The theming entry point: useTheme() hands every component the palette for the current
// light or dark scheme plus the shared spacing, layout, radius, size, type and motion scales.
// The scheme is the one picked in Settings, or the phone's own setting when that is System.

import { useColorScheme } from 'react-native';

import { resolveScheme, useThemeChoice } from './theme-choice';
import { elevation, layout, motion, palette, radius, size, spacing, type, type Colors } from './tokens';

export type { ColorName, Colors, TypeVariant } from './tokens';
export { useThemeChoice, type Scheme, type ThemeChoice } from './theme-choice';

export function useTheme() {
  const phoneScheme = useColorScheme();
  const choice = useThemeChoice();
  const scheme = resolveScheme(choice, phoneScheme);
  const colors: Colors = palette[scheme];
  return { scheme, colors, spacing, layout, radius, size, type, elevation, motion } as const;
}
