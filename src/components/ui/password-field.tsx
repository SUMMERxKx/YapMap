// Password input: a TextField that hides what's typed, with an eye button to show it.
//
// Showing or hiding only changes the masking: the field and screen stay as they are and the
// keyboard stays up. Suggestions and spell check are off in both states, so the iOS
// keyboard keeps the same height when it switches between its secure and plain layouts
// (a height change would make the screen jump), and the cursor is put back at the end,
// where Android otherwise moves it to the start.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme';

import { TextField } from '@/components/ui/text-field';

type Props = Omit<ComponentProps<typeof TextField>, 'secureTextEntry' | 'accessory' | 'selection'>;

export function PasswordField(props: Props) {
  const { colors, layout, size } = useTheme();
  const [visible, setVisible] = useState(false);
  // Set by the eye button and cleared on the next cursor move or keystroke, so it never
  // fights the user.
  const [cursorAtEnd, setCursorAtEnd] = useState(false);
  const end = props.value?.length ?? 0;

  let icon: 'eye-outline' | 'eye-off-outline' = 'eye-outline';
  let toggleLabel = 'Show password';
  if (visible) {
    icon = 'eye-off-outline';
    toggleLabel = 'Hide password';
  }

  return (
    <TextField
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      {...props}
      secureTextEntry={!visible}
      selection={cursorAtEnd ? { start: end, end } : undefined}
      onSelectionChange={(event) => {
        setCursorAtEnd(false);
        props.onSelectionChange?.(event);
      }}
      onChangeText={(text) => {
        setCursorAtEnd(false);
        props.onChangeText?.(text);
      }}
      accessory={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={toggleLabel}
          onPress={() => {
            setVisible((current) => !current);
            setCursorAtEnd(true);
          }}
          hitSlop={4}
          style={[styles.toggle, { width: layout.touchTarget, height: layout.touchTarget }]}>
          <Ionicons name={icon} size={size.iconLarge} color={colors.textSecondary} />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  toggle: { alignItems: 'center', justifyContent: 'center' },
});
