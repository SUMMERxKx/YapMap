// The only Text the app uses: themed colours, type scale, and capped font scaling.

import { Text, type TextProps } from 'react-native';

import { useTheme, type ColorName, type TypeVariant } from '@/theme';

/** The largest the system text size can make app text, so layouts stay usable at the biggest sizes. */
export const MAX_FONT_SCALE = 1.8;

type Props = TextProps & {
  variant?: TypeVariant;
  color?: ColorName;
  align?: 'left' | 'center' | 'right';
};

export function AppText({ variant = 'body', color = 'textPrimary', align, style, ...rest }: Props) {
  const { colors, type } = useTheme();
  return (
    <Text
      {...rest}
      // Respect the system text size, but cap it so layouts stay usable at the largest sizes.
      maxFontSizeMultiplier={rest.maxFontSizeMultiplier ?? MAX_FONT_SCALE}
      style={[type[variant], { color: colors[color], textAlign: align }, style]}
    />
  );
}
