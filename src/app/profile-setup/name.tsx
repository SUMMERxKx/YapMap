// Setup step 1: first name required, last name optional.

import { router } from 'expo-router';
import { useRef } from 'react';
import { Keyboard, type TextInputInstance } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { SetupStep } from '@/components/profile/setup-step';
import { TextField } from '@/components/ui/text-field';
import { LIMITS } from '@/data/constants';
import { hasVisibleText } from '@/lib/clean-text';
import { SETUP_STEPS, useProfileDraft } from '@/state/profile-draft';

export default function NameStep() {
  const { draft, update } = useProfileDraft();
  const lastNameInput = useRef<TextInputInstance>(null);
  const ready = hasVisibleText(draft.firstName);
  const next = () => {
    if (ready) {
      Keyboard.dismiss();
      router.push('/profile-setup/gender');
    }
  };

  return (
    <SetupStep step={1} total={SETUP_STEPS} title="What's your name?" canContinue={ready} onNext={next}>
      <TextField
        label="First name"
        required
        value={draft.firstName}
        onChangeText={(firstName) => update({ firstName })}
        maxLength={LIMITS.firstName}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
        placeholder="e.g. Alex"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => lastNameInput.current?.focus()}
      />
      <TextField
        ref={lastNameInput}
        label="Last name (optional)"
        value={draft.lastName}
        onChangeText={(lastName) => update({ lastName })}
        maxLength={LIMITS.lastName}
        autoComplete="family-name"
        textContentType="familyName"
        autoCapitalize="words"
        placeholder="e.g. Morgan"
        returnKeyType="next"
        onSubmitEditing={next}
      />
      <AppText variant="caption" color="textSecondary">
        People nearby see your first name, plus your last initial if you add a last name.
      </AppText>
    </SetupStep>
  );
}
