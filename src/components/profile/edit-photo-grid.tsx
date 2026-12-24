// Edit profile's photo grid: the profile picture first as "Main", then the extra photos, three
// to a row. Tap a photo to replace it, tap × to remove it, tap an empty tile to add.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PHOTO_RANGE } from '@/data/constants';
import { pickOnePhoto, pickPhotos } from '@/lib/pick-photos';
import { photoSource } from '@/lib/photo-source';
import { PHOTO_TOTAL } from '@/lib/profile-checks';
import { useTheme } from '@/theme';

type Props = {
  photoUri: string | null; // the profile picture, shown first as Main
  photos: string[]; // the extra photos
  onChangeMain: (uri: string | null) => void;
  onChangePhotos: (photos: string[]) => void;
};

const COLUMNS = 3;

export function EditPhotoGrid({ photoUri, photos, onChangeMain, onChangePhotos }: Props) {
  const { colors, radius, size, spacing } = useTheme();

  const addPhotos = async () => {
    const picked = await pickPhotos(PHOTO_RANGE.max - photos.length);
    if (picked.length === 0) return;
    onChangePhotos([...photos, ...picked].slice(0, PHOTO_RANGE.max));
  };

  // Tile 0 is the profile picture (cropped square, like at setup); tiles 1 on are the extras.
  const replace = async (tile: number) => {
    const picked = await pickOnePhoto({ square: tile === 0 });
    if (!picked) return;
    if (tile === 0) {
      onChangeMain(picked);
      return;
    }
    const updated = [...photos];
    updated[tile - 1] = picked;
    onChangePhotos(updated);
  };

  const remove = (tile: number) => {
    if (tile === 0) {
      onChangeMain(null);
      return;
    }
    onChangePhotos(photos.filter((_, index) => index !== tile - 1));
  };

  const name = (tile: number) => (tile === 0 ? 'main photo' : `photo ${tile + 1}`);

  const renderTile = (tile: number) => {
    const uri = tile === 0 ? photoUri : photos[tile - 1];
    const tileStyle = [styles.tile, { borderRadius: radius.tile, backgroundColor: colors.surfaceMuted }];

    if (uri) {
      return (
        <View key={tile} style={tileStyle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Replace ${name(tile)}`}
            onPress={() => replace(tile)}
            style={StyleSheet.absoluteFill}>
            <Image source={photoSource(uri)} style={StyleSheet.absoluteFill} contentFit="cover" />
          </Pressable>
          {tile === 0 && (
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
            accessibilityLabel={`Remove ${name(tile)}`}
            hitSlop={8}
            onPress={() => remove(tile)}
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

    // Empty: a dashed outline dark enough to see (3:1 or better), the same for every slot;
    // screen readers also hear which slots are required.
    const required = tile === 0 || tile - 1 < PHOTO_RANGE.min;
    let accessibilityLabel = `Add ${name(tile)}`;
    if (required) {
      accessibilityLabel += ', required';
    }
    return (
      <Pressable
        key={tile}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => (tile === 0 ? replace(0) : addPhotos())}
        style={[
          tileStyle,
          styles.empty,
          { backgroundColor: colors.surface, borderColor: colors.inputBorder },
        ]}>
        <Ionicons name="add" size={size.iconLarge} color={colors.green} />
      </Pressable>
    );
  };

  // Rows of equal-width tiles; the last row is topped up with spacers so its tiles stay a third wide.
  const rows: number[][] = [];
  for (let start = 0; start < PHOTO_TOTAL; start += COLUMNS) {
    rows.push(Array.from({ length: COLUMNS }, (_, offset) => start + offset));
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((row) => (
        <View key={row[0]} style={[styles.row, { gap: spacing.sm }]}>
          {row.map((tile) => (tile < PHOTO_TOTAL ? renderTile(tile) : <View key={tile} style={styles.spacer} />))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  tile: { flex: 1, aspectRatio: 3 / 4, overflow: 'hidden' },
  spacer: { flex: 1 },
  empty: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderStyle: 'dashed' },
  mainLabel: { position: 'absolute' },
  remove: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
