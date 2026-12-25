// Which look the person picked in Settings: follow the phone, or always light, or always dark.
// This file only holds the choice in memory so useTheme() can read it without touching storage.
// src/state/saved-theme.ts loads it at launch, saves it and passes it on to the phone's own parts.

import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

let current: ThemeChoice = 'system';
const listeners = new Set<() => void>();

export function getThemeChoice() {
  return current;
}

/** Changes the choice for the whole app at once. Saving it is up to saved-theme.ts. */
export function setThemeChoice(choice: ThemeChoice) {
  if (choice === current) return;
  current = choice;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useThemeChoice() {
  return useSyncExternalStore(subscribe, getThemeChoice, getThemeChoice);
}

/** The scheme to draw: the person's choice, or the phone's setting when they chose System. */
export function resolveScheme(choice: ThemeChoice, phoneScheme: string | null | undefined): Scheme {
  if (choice === 'light' || choice === 'dark') return choice;
  if (phoneScheme === 'dark') return 'dark';
  return 'light';
}
