// Root layout: themes the app (with the theme saved in Settings) and routes people to the right step
// (sign in -> profile setup -> the app) with guarded stacks.
// A hidden or suspended account sees the account-restricted screen instead of the app.

import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CantLoad } from '@/components/account/cant-load';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { loadThemeChoice } from '@/state/saved-theme';
import { init, useStore } from '@/state/store';
import { useTheme } from '@/theme';

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  const booted = useStore((state) => state.booted);
  const loadFailed = useStore((state) => state.loadFailed);
  const signedIn = useStore((state) => state.session !== null);
  const hasProfile = useStore((state) => state.profile !== null);
  const restricted = useStore((state) => state.restricted);
  const [themeLoaded, setThemeLoaded] = useState(false);

  // Which stack the person may see right now.
  const showSignIn = !signedIn;
  const showProfileSetup = signedIn && !hasProfile;
  const showRestricted = signedIn && hasProfile && restricted;
  const showApp = signedIn && hasProfile && !restricted;

  // Where a blocked screen sends the person: the first screen of the step they're on.
  // Without this the router falls back to the group's own path, and `(auth)` has no index.
  let currentStep: Href = '/welcome';
  if (showProfileSetup) {
    currentStep = '/profile-setup';
  } else if (showRestricted) {
    currentStep = '/account-restricted';
  } else if (showApp) {
    currentStep = '/';
  }

  let navTheme = DefaultTheme;
  let statusBarStyle: 'light' | 'dark' = 'dark';
  if (scheme === 'dark') {
    navTheme = DarkTheme;
    statusBarStyle = 'light';
  }

  // The navigation theme, with our own colours on top.
  const appNavTheme = {
    ...navTheme,
    colors: {
      ...navTheme.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.textPrimary,
      border: colors.border,
      primary: colors.green,
    },
  };

  // Restore the stored session, profile and theme once, before showing any screen, so the
  // first screen is already in the saved theme.
  useEffect(() => {
    void init();
    void loadThemeChoice().then(() => setThemeLoaded(true));
  }, []);

  if (!booted || !themeLoaded) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider value={appNavTheme}>
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          {/* Signed in, but the profile didn't load: a retry screen, never profile setup. */}
          {loadFailed && <CantLoad />}
          {!loadFailed && (
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
              <Stack.Protected guard={showSignIn} redirectTo={currentStep}>
                <Stack.Screen name="(auth)" />
              </Stack.Protected>
              {/* Exactly one of these is allowed at a time, so the app always lands on the right step. */}
              <Stack.Protected guard={showProfileSetup} redirectTo={currentStep}>
                <Stack.Screen name="profile-setup" />
              </Stack.Protected>
              <Stack.Protected guard={showRestricted} redirectTo={currentStep}>
                <Stack.Screen name="account-restricted" />
              </Stack.Protected>
              <Stack.Protected guard={showApp} redirectTo={currentStep}>
                <Stack.Screen name="(app)" />
              </Stack.Protected>
              {/* Reading pages, open whether signed in or not (sign-up and Settings link to them). */}
              <Stack.Screen name="guidelines" />
              <Stack.Screen name="acknowledgements" />
            </Stack>
          )}
          <OfflineBanner />
        </View>
        <StatusBar style={statusBarStyle} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
