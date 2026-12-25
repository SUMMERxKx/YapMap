// The theme picked in Settings, remembered on this phone for everyone who uses it. It is not
// tied to an account, so it stays through sign out and account switches and also applies to
// the welcome and sign in screens.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';

import { getThemeChoice, setThemeChoice, THEME_CHOICES, type ThemeChoice } from '@/theme/theme-choice';

const STORAGE_KEY = 'yap.theme';

/** A saved value as a choice. Anything unknown, or nothing saved, means System. */
export function parseThemeChoice(value: unknown): ThemeChoice {
  const known = THEME_CHOICES.find((choice) => choice === value);
  return known ?? 'system';
}

/**
 * Reads the saved choice once at launch, before the first screen is drawn. Never rejects:
 * if storage can't be read the app simply follows the phone.
 */
export async function loadThemeChoice() {
  let choice: ThemeChoice = 'system';
  try {
    choice = parseThemeChoice(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    // Keep System.
  }
  setThemeChoice(choice);
  // System is what the phone does anyway, so only a fixed choice needs passing on.
  if (choice !== 'system') applyToPhone(choice);
}

/** Switches the whole app now, then saves. Returns the write so Settings can report a failure. */
export function chooseTheme(choice: ThemeChoice) {
  if (choice !== getThemeChoice()) {
    setThemeChoice(choice);
    applyToPhone(choice);
  }
  return AsyncStorage.setItem(STORAGE_KEY, choice);
}

// The phone's own parts (alerts, the keyboard, the map and the date picker) follow the phone's
// setting unless told otherwise. The web has no such switch, so there only Yap's colours change.
function applyToPhone(choice: ThemeChoice) {
  if (Platform.OS === 'web') return;
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}
