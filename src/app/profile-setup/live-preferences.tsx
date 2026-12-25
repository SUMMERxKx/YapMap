// Final setup step: save device preferences before publishing the completed profile.

import { useState } from 'react';
import { Alert } from 'react-native';

import { LivePreferencesFields } from '@/components/live/live-preferences-fields';
import { SetupStep } from '@/components/profile/setup-step';
import { PHOTO_RANGE } from '@/data/constants';
import { errorMessage } from '@/lib/error-message';
import { draftFromPreferences, preferencesFromDraft } from '@/lib/live-duration';
import { SETUP_STEPS, useProfileDraft } from '@/state/profile-draft';
import { saveLivePreferences, saveProfile, useStore } from '@/state/store';

export default function LivePreferencesStep() {
  const { draft } = useProfileDraft();
  const saved = useStore((state) => state.livePreferences);
  const [livePreferences, setLivePreferences] = useState(() => draftFromPreferences(saved));
  const [saving, setSaving] = useState(false);
  // Null while the typed minutes can't be used, so a length outside the range is never saved.
  const preferences = preferencesFromDraft(livePreferences);
  const ready = !!draft.gender && !!draft.photoUri && draft.photos.length >= PHOTO_RANGE.min && preferences !== null;

  const finish = async () => {
    const { gender, photoUri } = draft;
    if (!gender || !photoUri || !preferences || !ready || saving) return;
    setSaving(true);
    try {
      await saveLivePreferences(preferences);
      await saveProfile({
        ...draft,
        gender,
        photoUri,
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        intro: draft.intro.trim(),
      });
    } catch (error) {
      Alert.alert('Could not finish setup', errorMessage(error, 'Check your connection and try again.'));
      setSaving(false);
    }
  };

  return (
    <SetupStep
      step={7}
      total={SETUP_STEPS}
      title="Live preferences"
      subtitle="Choose your duration and note for when you go live. You can change these any time in Settings."
      nextLabel="Finish"
      canContinue={ready}
      onNext={finish}
      loading={saving}>
      <LivePreferencesFields value={livePreferences} onChange={setLivePreferences} />
    </SetupStep>
  );
}
