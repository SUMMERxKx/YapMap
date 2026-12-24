// Edit your gender and whether it shows on your profile. Done keeps the change; Back drops it.

import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EditTopBar } from '@/components/profile/edit-top-bar';
import { RadioOption } from '@/components/ui/radio-option';
import { Screen } from '@/components/ui/screen';
import { ToggleRow } from '@/components/ui/toggle-row';
import { GENDERS } from '@/data/constants';
import { useProfileDraft } from '@/state/profile-draft';
import { useTheme } from '@/theme';

export default function EditGender() {
  const { spacing } = useTheme();
  const { draft, update } = useProfileDraft();
  const [gender, setGender] = useState(draft.gender);
  const [showGender, setShowGender] = useState(draft.showGender);
  const preferNotToSay = gender === 'prefer-not';

  let showGenderDescription = 'Turn this off to keep it private.';
  if (preferNotToSay) {
    showGenderDescription = 'Nothing is shown when you choose "Prefer not to say".';
  }

  const done = () => {
    update({ gender, showGender });
    router.back();
  };

  return (
    <Screen scroll header={<EditTopBar title="Gender" onDone={done} />}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Gender" style={{ gap: spacing.sm }}>
        {GENDERS.map((option) => (
          <RadioOption
            key={option.value}
            label={option.label}
            selected={gender === option.value}
            onPress={() => setGender(option.value)}
          />
        ))}
      </View>
      <ToggleRow
        label="Show my gender on my profile"
        description={showGenderDescription}
        value={showGender && !preferNotToSay}
        onChange={setShowGender}
        disabled={preferNotToSay}
      />
    </Screen>
  );
}
