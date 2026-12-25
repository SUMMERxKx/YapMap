// Setup step 5: pick 3 to 5 interests.

import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Chip } from '@/components/ui/chip';
import { SetupStep } from '@/components/profile/setup-step';
import { INTERESTS, INTEREST_RANGE } from '@/data/constants';
import { SETUP_STEPS, useProfileDraft } from '@/state/profile-draft';
import { useTheme } from '@/theme';

export default function InterestsStep() {
  const { spacing } = useTheme();
  const { draft, update } = useProfileDraft();
  const picked = draft.interests;
  const atMax = picked.length >= INTEREST_RANGE.max;

  // Tapping a picked interest removes it; tapping a new one adds it, up to the maximum.
  const toggle = (interest: string) => {
    if (picked.includes(interest)) {
      update({ interests: picked.filter((item) => item !== interest) });
      return;
    }
    if (atMax) return;
    update({ interests: [...picked, interest] });
  };

  return (
    <SetupStep
      step={5}
      total={SETUP_STEPS}
      title="What are you into?"
      subtitle={`Pick ${INTEREST_RANGE.min} to ${INTEREST_RANGE.max}, so people have something to talk about.`}
      canContinue={picked.length >= INTEREST_RANGE.min}
      onNext={() => router.push('/profile-setup/photos')}>
      <AppText
        variant="caption"
        color="textSecondary"
        accessibilityLiveRegion="polite"
        style={{ fontVariant: ['tabular-nums'] }}>
        {picked.length}/{INTEREST_RANGE.max} picked
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {INTERESTS.map((interest) => {
          const selected = picked.includes(interest);
          return (
            <Chip
              key={interest}
              label={interest}
              selected={selected}
              disabled={!selected && atMax}
              onPress={() => toggle(interest)}
            />
          );
        })}
      </View>
    </SetupStep>
  );
}
