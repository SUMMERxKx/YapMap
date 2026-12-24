// Picking profile photos from the library: the picker options, the checks in picked-photo.ts,
// and the alert when a photo can't be used. Shared by the setup photo grid and Edit profile.

import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { photoProblem } from '@/lib/picked-photo';

/** Picks one photo; the profile picture is cropped square. Resolves to its URI, or null. */
export async function pickOnePhoto({ square = false }: { square?: boolean } = {}): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
  if (square) {
    options.allowsEditing = true;
    options.aspect = [1, 1];
  }
  const result = await ImagePicker.launchImageLibraryAsync(options);
  const picked = result.assets?.[0];
  if (result.canceled || !picked) return null;
  const problem = photoProblem(picked);
  if (problem) {
    Alert.alert("Can't use that photo", problem);
    return null;
  }
  return picked.uri;
}

/**
 * Picks up to `limit` photos at once. Photos that can't be used are left out, and the first
 * reason is shown. Resolves to the usable URIs (empty when cancelled).
 */
export async function pickPhotos(limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 0.8,
  });
  if (result.canceled) return [];
  const pickedUris: string[] = [];
  let firstProblem: string | null = null;
  for (const asset of result.assets) {
    const problem = photoProblem(asset);
    if (problem) {
      firstProblem ??= problem;
    } else {
      pickedUris.push(asset.uri);
    }
  }
  if (firstProblem) Alert.alert("Some photos couldn't be added", firstProblem);
  return pickedUris.slice(0, limit);
}
