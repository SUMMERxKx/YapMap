import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { LivePreferencesFields } from '@/components/live/live-preferences-fields';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TopBar } from '@/components/ui/top-bar';
import { errorMessage } from '@/lib/error-message';
import { draftFromPreferences, preferencesFromDraft } from '@/lib/live-duration';
import { saveLivePreferences, useStore } from '@/state/store';

export default function LivePreferencesScreen() {
  const saved = useStore((state) => state.livePreferences);
  const availability = useStore((state) => state.availability);
  const live = availability !== null;
  const [draft, setDraft] = useState(() =>
    draftFromPreferences(availability ? { ...saved, note: availability.note } : saved),
  );
  // Null while the typed minutes can't be used, so a length outside the range is never saved.
  const preferences = preferencesFromDraft(draft);

  const save = async () => {
    if (!preferences) return;
    try {
      await saveLivePreferences(preferences);
      router.back();
    } catch (error) {
      Alert.alert('Could not save your preferences', errorMessage(error, 'Try again.'));
    }
  };

  return (
    <Screen scroll footer={<Button label="Save preferences" onPress={save} disabled={!preferences} />}>
      <TopBar leading={<IconButton icon="arrow-back" label="Back" onPress={() => router.back()} />} />
      <ScreenHeader
        title="Live preferences"
        subtitle={
          live
            ? 'Your note updates your current live session right away. Duration applies to your next live session.'
            : 'Choose your duration and note for your next live session. You can change these any time in Settings.'
        }
      />
      <LivePreferencesFields value={draft} onChange={setDraft} />
    </Screen>
  );
}
