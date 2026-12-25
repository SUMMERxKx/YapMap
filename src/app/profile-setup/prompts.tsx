// Setup step 4: prompts. Optional and recommended, so the step can be skipped.

import { router } from 'expo-router';

import { PromptEditor } from '@/components/profile/prompts';
import { SetupStep } from '@/components/profile/setup-step';
import { InfoNote } from '@/components/ui/info-note';
import { PROMPT_RANGE } from '@/data/constants';
import { SETUP_STEPS, useProfileDraft } from '@/state/profile-draft';

export default function PromptsStep() {
  const { draft } = useProfileDraft();
  const none = draft.prompts.length === 0;
  return (
    <SetupStep
      step={4}
      total={SETUP_STEPS}
      title="Give people something to ask you"
      subtitle={`Pick up to ${PROMPT_RANGE.max} prompts and answer them in a line or two. They show on your profile, so people nearby have an easy way to start a chat.`}
      nextLabel={none ? 'Skip for now' : 'Next'}
      canContinue
      onNext={() => router.push('/profile-setup/interests')}>
      {none && (
        <InfoNote tone="green" icon="sparkles-outline" title="Recommended">
          You can skip this and add prompts later from Edit profile.
        </InfoNote>
      )}
      <PromptEditor prompts={draft.prompts} flow="profile-setup" />
    </SetupStep>
  );
}
