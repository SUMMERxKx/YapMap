// The pinned bar on Edit profile and its editor screens: Back, a centred title, and Done.

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button, IconButton } from '@/components/ui/button';
import { useTheme } from '@/theme';

type Props = {
  title: string;
  // Done may be async (saving); the button shows a spinner and ignores taps until it finishes.
  onDone: () => void | Promise<unknown>;
  doneHint?: string;
};

export function EditTopBar({ title, onDone, doneHint }: Props) {
  const { colors, layout, spacing } = useTheme();
  return (
    <View
      style={[
        styles.bar,
        {
          minHeight: layout.topBarHeight,
          paddingHorizontal: spacing.lg,
          gap: spacing.sm,
          backgroundColor: colors.background,
          borderBottomColor: colors.border,
        },
      ]}>
      <IconButton icon="arrow-back" label="Back" variant="bare" onPress={() => router.back()} />
      <AppText variant="titleSmall" align="center" numberOfLines={1} accessibilityRole="header" style={styles.title}>
        {title}
      </AppText>
      <Button label="Done" variant="link" onPress={onDone} accessibilityHint={doneHint} style={styles.done} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1 },
  // As wide as the Back button, so the title stays centred.
  done: { minWidth: 44 },
});
