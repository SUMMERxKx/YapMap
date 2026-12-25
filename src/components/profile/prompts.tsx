// Profile prompts: the card an answer shows as on a profile, and the list sign-up and Edit
// profile use to show the answers so far and add more. Picking a prompt and writing the answer
// happen on their own screens (prompt-screens.tsx).

import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PROMPT_RANGE, promptText } from '@/data/constants';
import type { PromptAnswer } from '@/data/types';
import { useTheme } from '@/theme';

/** Where each flow keeps its prompt screens, as typed routes. */
export const PROMPT_ROUTES = {
  'profile-setup': { pick: '/profile-setup/prompt-pick', answer: '/profile-setup/prompt-answer' },
  'edit-profile': { pick: '/edit-profile/prompt-pick', answer: '/edit-profile/prompt-answer' },
} as const;

export type PromptFlow = keyof typeof PROMPT_ROUTES;

/** One answer as people see it on a profile: the prompt small, the answer large. */
export function PromptCard({ entry }: { entry: PromptAnswer }) {
  const { spacing } = useTheme();
  const text = promptText(entry.prompt);
  if (!text) return null;
  return (
    <Card style={{ gap: spacing.sm }}>
      <AppText variant="label" color="textSecondary" style={{ textTransform: 'uppercase' }}>
        {text}
      </AppText>
      <AppText variant="heading">{entry.answer}</AppText>
    </Card>
  );
}

type EditorProps = {
  prompts: PromptAnswer[];
  flow: PromptFlow;
  showCount?: boolean; // off where a section title already shows the count
};

/** The answers so far, each opening its answer screen, and a button to add one while there's room. */
export function PromptEditor({ prompts, flow, showCount = true }: EditorProps) {
  const { spacing } = useTheme();
  const routes = PROMPT_ROUTES[flow];

  return (
    <View style={{ gap: spacing.sm }}>
      {prompts.map((entry, index) => {
        const text = promptText(entry.prompt) ?? 'Prompt';
        return (
          <Card
            key={entry.prompt}
            accessibilityLabel={`${text}, ${entry.answer}`}
            accessibilityHint="Edit your answer, change the prompt or remove it"
            onPress={() => router.push({ pathname: routes.answer, params: { prompt: entry.prompt, index: String(index) } })}
            style={{ gap: spacing.xs }}>
            <AppText variant="labelMedium" color="textSecondary">
              {text}
            </AppText>
            <AppText variant="bodyMedium" numberOfLines={3}>
              {entry.answer}
            </AppText>
          </Card>
        );
      })}
      {prompts.length < PROMPT_RANGE.max && (
        <Button label="Add a prompt" icon="add" variant="secondary" onPress={() => router.push(routes.pick)} />
      )}
      {showCount && (
        <AppText
          variant="caption"
          color="textSecondary"
          accessibilityLiveRegion="polite"
          style={{ fontVariant: ['tabular-nums'] }}>
          {prompts.length} of {PROMPT_RANGE.max} added
        </AppText>
      )}
    </View>
  );
}
