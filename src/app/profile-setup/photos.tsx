// Setup step 6: 3 to 6 photos. The first is the main photo, then live preferences.

import { router } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { PhotoGrid } from '@/components/profile/photo-grid';
import { SetupStep } from '@/components/profile/setup-step';
import { PHOTO_RANGE } from '@/data/constants';
import { SETUP_STEPS, useProfileDraft } from '@/state/profile-draft';

export default function PhotosStep() {
  const { draft, update } = useProfileDraft();
  const ready = draft.photos.length >= PHOTO_RANGE.min;

  let progressText = `${draft.photos.length} of ${PHOTO_RANGE.min} required added.`;
  if (ready) {
    progressText = `${draft.photos.length} added. You can add up to ${PHOTO_RANGE.max}.`;
  }

  return (
    <SetupStep
      step={6}
      total={SETUP_STEPS}
      title="Add your photos"
      subtitle={`Add ${PHOTO_RANGE.min} to ${PHOTO_RANGE.max}. The first is your main photo, so a clear photo of your face works best. Tap a photo to make it your main one.`}
      canContinue={ready}
      onNext={() => router.push('/profile-setup/live-preferences')}>
      <PhotoGrid photos={draft.photos} onChange={(photos) => update({ photos })} />
      <AppText variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
        {progressText}
      </AppText>
    </SetupStep>
  );
}
