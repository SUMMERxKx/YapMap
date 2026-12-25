// The profile photo grid, used by sign-up and Edit profile: up to 6 photos, three to a row, the
// first marked Main. Tap a photo to make it the main photo, replace it or remove it, tap × to
// remove it, and tap an empty tile to add photos.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Alert, Pressable, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PHOTO_RANGE } from '@/data/constants';
import { pickOnePhoto, pickPhotos } from '@/lib/pick-photos';
import { photoSource } from '@/lib/photo-source';
import { makeMain } from '@/lib/profile-checks';
import { useTheme } from '@/theme';

type Props = {
  photos: string[]; // in order, and the first is the main photo
  onChange: (photos: string[]) => void;
};

const COLUMNS = 3;

const tileName = (index: number) => (index === 0 ? 'main photo' : `photo ${index + 1}`);

export function PhotoGrid({ photos, onChange }: Props) {
  const { colors, radius, size, spacing } = useTheme();

  const addPhotos = async () => {
    const picked = await pickPhotos(PHOTO_RANGE.max - photos.length);
    if (picked.length === 0) return;
    onChange([...photos, ...picked].slice(0, PHOTO_RANGE.max));
  };

  const replace = async (index: number) => {
    const picked = await pickOnePhoto();
    if (!picked) return;
    const updated = [...photos];
    updated[index] = picked;
    onChange(updated);
  };

  const remove = (index: number) => onChange(photos.filter((_, photoIndex) => photoIndex !== index));

  const openMenu = (index: number) => {
    const options: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (index > 0) options.push({ text: 'Make main photo', onPress: () => onChange(makeMain(photos, index)) });
    options.push(
      { text: 'Replace', onPress: () => replace(index) },
      { text: 'Remove', style: 'destructive', onPress: () => remove(index) },
      { text: 'Cancel', style: 'cancel' },
    );
    Alert.alert(index === 0 ? 'Main photo' : `Photo ${index + 1}`, undefined, options, { cancelable: true });
  };

  // Screen readers get the same choices as the menu, straight from the tile.
  const onAccessibilityAction = (index: number, event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'makeMain') onChange(makeMain(photos, index));
    if (event.nativeEvent.actionName === 'remove') remove(index);
    if (event.nativeEvent.actionName === 'activate') openMenu(index);
  };

  const renderTile = (index: number) => {
    const uri = photos[index];
    const tileStyle = [styles.tile, { borderRadius: radius.tile, backgroundColor: colors.surfaceMuted }];

    if (uri) {
      const actions = [{ name: 'activate' }, { name: 'remove', label: 'Remove' }];
      if (index > 0) actions.splice(1, 0, { name: 'makeMain', label: 'Make main photo' });
      return (
        <View style={tileStyle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={index === 0 ? 'Main photo' : `Photo ${index + 1}`}
            accessibilityHint={index === 0 ? 'Replace or remove it' : 'Make it your main photo, replace or remove it'}
            accessibilityActions={actions}
            onAccessibilityAction={(event) => onAccessibilityAction(index, event)}
            onPress={() => openMenu(index)}
            style={StyleSheet.absoluteFill}>
            <Image source={photoSource(uri)} style={StyleSheet.absoluteFill} contentFit="cover" />
          </Pressable>
          {index === 0 && (
            <View
              pointerEvents="none"
              style={[
                styles.mainLabel,
                {
                  left: spacing.sm - spacing.xxs,
                  bottom: spacing.sm - spacing.xxs,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: spacing.xxs,
                  borderRadius: radius.pill,
                  backgroundColor: colors.textPrimary,
                },
              ]}>
              <AppText variant="labelMedium" style={{ color: colors.surface }}>
                Main
              </AppText>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${tileName(index)}`}
            hitSlop={8}
            onPress={() => remove(index)}
            style={[
              styles.remove,
              {
                top: spacing.sm - spacing.xxs,
                right: spacing.sm - spacing.xxs,
                width: size.photoAction,
                height: size.photoAction,
                borderRadius: size.photoAction / 2,
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}>
            <Ionicons name="close" size={size.iconSmall} color={colors.textPrimary} />
          </Pressable>
        </View>
      );
    }

    // Empty: a dashed outline dark enough to see (3:1 or better), the same for every slot.
    // Screen readers also hear which slots are required.
    let accessibilityLabel = `Add ${tileName(index)}`;
    if (index < PHOTO_RANGE.min) {
      accessibilityLabel += ', required';
    }
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={addPhotos}
        style={[tileStyle, styles.empty, { backgroundColor: colors.surface, borderColor: colors.inputBorder }]}>
        <Ionicons name="add" size={size.iconLarge} color={colors.green} />
      </Pressable>
    );
  };

  // Rows of equal-width tiles, three to a row.
  const rows: number[][] = [];
  for (let start = 0; start < PHOTO_RANGE.max; start += COLUMNS) {
    rows.push(Array.from({ length: COLUMNS }, (_, offset) => start + offset));
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((row) => (
        <View key={row[0]} style={[styles.row, { gap: spacing.sm }]}>
          {row.map((index) => (
            <View key={index} style={styles.cell}>
              {renderTile(index)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  // Each tile fills an equal cell, so an empty tile's border can't make it wider than a photo.
  cell: { flex: 1 },
  tile: { width: '100%', aspectRatio: 3 / 4, overflow: 'hidden' },
  empty: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderStyle: 'dashed' },
  mainLabel: { position: 'absolute' },
  remove: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
