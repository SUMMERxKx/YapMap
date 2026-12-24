// Edit your first and last name. Done keeps the change in the draft; Back drops it.

import { router } from 'expo-router';
import { useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { EditTopBar } from '@/components/profile/edit-top-bar';
import { AppText } from '@/components/ui/app-text';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { LIMITS } from '@/data/constants';
import { useProfileDraft } from '@/state/profile-draft';

export default function EditName() {
  const { draft, update } = useProfileDraft();
  const [firstName, setFirstName] = useState(draft.firstName);
  const [lastName, setLastName] = useState(draft.lastName);
  const lastNameInput = useRef<TextInputInstance>(null);

  const done = () => {
    update({ firstName, lastName });
    router.back();
  };

  return (
    <Screen scroll compact header={<EditTopBar title="Name" onDone={done} />}>
      <TextField
        label="First name"
        required
        value={firstName}
        onChangeText={setFirstName}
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
        value={lastName}
        onChangeText={setLastName}
        maxLength={LIMITS.lastName}
        autoComplete="family-name"
        textContentType="familyName"
        autoCapitalize="words"
        placeholder="e.g. Morgan"
        returnKeyType="done"
        onSubmitEditing={done}
      />
      <AppText variant="caption" color="textSecondary">
        People nearby see your first name, plus your last name if you add one.
      </AppText>
    </Screen>
  );
}
