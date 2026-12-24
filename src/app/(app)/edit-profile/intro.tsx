// Edit your intro. Done keeps the change in the draft; Back drops it.

import { router } from 'expo-router';
import { useState } from 'react';

import { EditTopBar } from '@/components/profile/edit-top-bar';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { LIMITS } from '@/data/constants';
import { useProfileDraft } from '@/state/profile-draft';

export default function EditIntro() {
  const { draft, update } = useProfileDraft();
  const [intro, setIntro] = useState(draft.intro);

  const done = () => {
    update({ intro });
    router.back();
  };

  return (
    <Screen scroll compact header={<EditTopBar title="Intro" onDone={done} />}>
      <TextField
        label="Intro"
        required
        value={intro}
        onChangeText={setIntro}
        maxLength={LIMITS.intro}
        showCounter
        multiline
        placeholder="e.g. Studying computer science, always up for talking about startups, films or the best coffee in town."
      />
    </Screen>
  );
}
