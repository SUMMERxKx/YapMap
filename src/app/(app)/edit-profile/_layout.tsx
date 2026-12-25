// Edit profile: the main editor plus one screen per part (name, gender, intro, prompts, interests).
// They share one draft of the saved profile; nothing is saved until Done on the main screen.

import { Stack } from 'expo-router';

import type { Profile } from '@/data/types';
import { ProfileDraftProvider, type ProfileDraft } from '@/state/profile-draft';
import { useStore } from '@/state/store';
import { useTheme } from '@/theme';

/** The saved profile as an editable draft (everything but its id). */
function draftOf(profile: Profile | null): ProfileDraft | undefined {
  if (!profile) return undefined;
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    gender: profile.gender,
    showGender: profile.showGender,
    intro: profile.intro,
    interests: profile.interests,
    prompts: profile.prompts,
    photos: profile.photos,
    isAdult: profile.isAdult,
  };
}

export default function EditProfileLayout() {
  const { colors } = useTheme();
  const profile = useStore((state) => state.profile);
  return (
    <ProfileDraftProvider initial={draftOf(profile)}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'ios_from_right', // the iPhone slide on Android too; iOS keeps its own
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="name" />
        <Stack.Screen name="gender" />
        <Stack.Screen name="intro" />
        <Stack.Screen name="prompt-pick" />
        <Stack.Screen name="prompt-answer" />
        <Stack.Screen name="interests" />
      </Stack>
    </ProfileDraftProvider>
  );
}
