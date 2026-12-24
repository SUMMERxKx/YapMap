// Pick 3 to 5 interests. Done keeps the change in the draft; Back drops it.

import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EditTopBar } from '@/components/profile/edit-top-bar';
import { AppText } from '@/components/ui/app-text';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { INTERESTS, INTEREST_RANGE } from '@/data/constants';
import { useProfileDraft } from '@/state/profile-draft';
import { useTheme } from '@/theme';

export default function EditInterests() {
  const { spacing } = useTheme();
  const { draft, update } = useProfileDraft();
  const [picked, setPicked] = useState(draft.interests);
  const atMax = picked.length >= INTEREST_RANGE.max;

  // Tapping a picked interest removes it; tapping a new one adds it, up to the maximum.
  const toggle = (interest: string) => {
    if (picked.includes(interest)) {
      setPicked(picked.filter((item) => item !== interest));
      return;
    }
    if (atMax) return;
    setPicked([...picked, interest]);
  };

  const done = () => {
    update({ interests: picked });
    router.back();
  };

  return (
    <Screen scroll header={<EditTopBar title="Interests" onDone={done} />}>
      <AppText color="textSecondary">
        Pick {INTEREST_RANGE.min} to {INTEREST_RANGE.max}, so people have something to talk about.
      </AppText>
      <AppText
        variant="caption"
        color="textSecondary"
        accessibilityLiveRegion="polite"
        style={{ fontVariant: ['tabular-nums'] }}>
        {picked.length} of {INTEREST_RANGE.max} picked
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
    </Screen>
  );
}
