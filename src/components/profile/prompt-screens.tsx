// The two prompt screens, shared by sign-up and Edit profile: pick a prompt, then write the answer.
// Both work on the flow's draft. The answer screen's Done keeps the answer, Back drops it.

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { EditTopBar } from '@/components/profile/edit-top-bar';
import { PROMPT_ROUTES, type PromptFlow } from '@/components/profile/prompts';
import { AppText } from '@/components/ui/app-text';
import { Button, IconButton } from '@/components/ui/button';
import { ListGroup, ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { TopBar } from '@/components/ui/top-bar';
import { LIMITS, PROMPT_RANGE, PROMPT_SECTIONS, PROMPTS, promptText } from '@/data/constants';
import type { PromptId } from '@/data/types';
import { isAnswerReady } from '@/lib/profile-checks';
import { useProfileDraft } from '@/state/profile-draft';
import { useTheme } from '@/theme';

// `index` is the answer being changed, missing for a new one. `answer` carries what was typed
// while someone goes back to pick a different prompt.
type Params = { prompt?: string; index?: string; answer?: string };

function indexFrom(params: Params): number | null {
  if (params.index === undefined) return null;
  const index = Number(params.index);
  return Number.isInteger(index) && index >= 0 ? index : null;
}

/** Every prompt, by section, without the ones already answered on this profile. */
export function PromptPickScreen({ flow }: { flow: PromptFlow }) {
  const { spacing } = useTheme();
  const params = useLocalSearchParams<Params>();
  const { draft } = useProfileDraft();
  const index = indexFrom(params);
  const answered = new Set(draft.prompts.filter((_, at) => at !== index).map((entry) => entry.prompt));

  const pick = (prompt: PromptId) => {
    const next: Params = { prompt };
    if (index !== null) next.index = String(index);
    if (params.answer !== undefined) next.answer = params.answer;
    // Replaces the list, so Back from the answer returns to where the prompt was added.
    router.replace({ pathname: PROMPT_ROUTES[flow].answer, params: next });
  };

  return (
    <Screen
      scroll
      header={
        <TopBar leading={<IconButton icon="arrow-back" label="Back" variant="bare" onPress={() => router.back()} />}>
          <AppText variant="titleSmall" numberOfLines={1} accessibilityRole="header">
            Pick a prompt
          </AppText>
        </TopBar>
      }>
      {PROMPT_SECTIONS.map((section) => {
        const choices = PROMPTS.filter((prompt) => prompt.section === section && !answered.has(prompt.id));
        if (choices.length === 0) return null;
        return (
          <View key={section} style={{ gap: spacing.sm }}>
            <AppText variant="titleSmall" accessibilityRole="header">
              {section}
            </AppText>
            <ListGroup corners="panel">
              {choices.map((prompt, at) => (
                <ListRow
                  key={prompt.id}
                  label={prompt.text}
                  onPress={() => pick(prompt.id)}
                  last={at === choices.length - 1}
                />
              ))}
            </ListGroup>
          </View>
        );
      })}
    </Screen>
  );
}

/** The chosen prompt and a field for the answer, with ways to change the prompt or remove it. */
export function PromptAnswerScreen({ flow }: { flow: PromptFlow }) {
  const { spacing } = useTheme();
  const params = useLocalSearchParams<Params>();
  const { draft, update } = useProfileDraft();
  const index = indexFrom(params);
  const saved = index === null ? undefined : draft.prompts[index];
  const prompt = (params.prompt ?? saved?.prompt ?? '') as PromptId;
  const text = promptText(prompt);
  const [answer, setAnswer] = useState(params.answer ?? saved?.answer ?? '');

  const done = () => {
    if (!text || !isAnswerReady(answer)) {
      Alert.alert('Add an answer', `Write up to ${LIMITS.promptAnswer} characters, or go back to skip this prompt.`);
      return;
    }
    const prompts = [...draft.prompts];
    const entry = { prompt, answer };
    if (saved) {
      prompts[index!] = entry;
    } else {
      prompts.push(entry);
    }
    update({ prompts: prompts.slice(0, PROMPT_RANGE.max) });
    router.back();
  };

  const changePrompt = () => {
    const next: Params = { answer };
    if (saved) next.index = String(index);
    router.replace({ pathname: PROMPT_ROUTES[flow].pick, params: next });
  };

  const remove = () => {
    update({ prompts: draft.prompts.filter((_, at) => at !== index) });
    router.back();
  };

  return (
    <Screen scroll compact header={<EditTopBar title="Your answer" onDone={done} doneHint="Keeps this answer" />}>
      <AppText variant="heading" accessibilityRole="header">
        {text ?? 'This prompt is no longer offered'}
      </AppText>
      <TextField
        label="Your answer"
        required
        value={answer}
        onChangeText={setAnswer}
        maxLength={LIMITS.promptAnswer}
        showCounter
        multiline
        placeholder="Keep it short and easy to reply to."
      />
      <View style={{ gap: spacing.sm }}>
        <Button label="Change prompt" icon="swap-horizontal" variant="secondary" onPress={changePrompt} />
        {saved && <Button label="Remove prompt" variant="destructiveSoft" onPress={remove} />}
      </View>
    </Screen>
  );
}
