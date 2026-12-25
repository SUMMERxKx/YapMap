// Final setup step: save device preferences before publishing the completed profile.

import { useState } from 'react';
import { Alert } from 'react-native';

import { LivePreferencesFields } from '@/components/live/live-preferences-fields';
import { SetupStep } from '@/components/profile/setup-step';
import { PHOTO_RANGE } from '@/data/constants';
import { errorMessage } from '@/lib/error-message';
import { promptsInRange } from '@/lib/profile-checks';
import { SETUP_STEPS, useProfileDraft } from '@/state/profile-draft';
import { saveLivePreferences, saveProfile, useStore } from '@/state/store';

export default function LivePreferencesStep() {
  const { draft } = useProfileDraft();
  const saved = useStore((state) => state.livePreferences);
  const [preferences, setPreferences] = useState(saved);
  const [saving, setSaving] = useState(false);
  const ready = !!draft.gender && draft.photos.length >= PHOTO_RANGE.min && promptsInRange(draft.prompts);

  const finish = async () => {
    const { gender } = draft;
    if (!gender || !ready || saving) return;
    setSaving(true);
    try {
      await saveLivePreferences(preferences);
      await saveProfile({
        ...draft,
        gender,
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
      <LivePreferencesFields value={preferences} onChange={setPreferences} />
    </SetupStep>
  );
}
