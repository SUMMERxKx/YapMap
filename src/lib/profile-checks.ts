// What a profile still needs before it can be saved, and the photo and prompt rules. The same
// rules drive Done on Edit profile and the Ready badge on the Profile tab, and the server
// enforces the limits too.

import { INTEREST_RANGE, LIMITS, PHOTO_RANGE, PROMPT_RANGE, promptText } from '@/data/constants';
import type { Profile, PromptAnswer } from '@/data/types';
import { hasVisibleText } from '@/lib/clean-text';

type ProfileParts = Pick<Profile, 'photos' | 'firstName' | 'intro' | 'interests' | 'isAdult'> & {
  gender: Profile['gender'] | null;
};

/** Everything still needed, in the order the editor shows it, e.g. ["an intro"]. Prompts are optional. */
export function missingProfileParts(values: ProfileParts): string[] {
  const missing: string[] = [];
  if (values.photos.length < PHOTO_RANGE.min) missing.push(`at least ${PHOTO_RANGE.min} photos`);
  if (!hasVisibleText(values.firstName)) missing.push('your first name');
  if (!values.gender) missing.push('your gender');
  if (!hasVisibleText(values.intro)) missing.push('an intro');
  if (values.interests.length < INTEREST_RANGE.min) missing.push(`at least ${INTEREST_RANGE.min} interests`);
  if (!values.isAdult) missing.push('confirmation that you are 18 or older');
  return missing;
}

/** The photos with the one at `index` moved to the front, as the main photo. */
export function makeMain(photos: string[], index: number): string[] {
  const chosen = photos[index];
  if (index <= 0 || chosen === undefined) return photos;
  return [chosen, ...photos.filter((_, photoIndex) => photoIndex !== index)];
}

/** True for an answer that can be saved: some visible text, within the length limit. */
export function isAnswerReady(answer: string) {
  return hasVisibleText(answer) && answer.trim().length <= LIMITS.promptAnswer;
}

/** True when the prompts are within PROMPT_RANGE. */
export function promptsInRange(prompts: PromptAnswer[]) {
  return prompts.length >= PROMPT_RANGE.min && prompts.length <= PROMPT_RANGE.max;
}

/** Only the prompts this build can show, e.g. dropping one added by a newer app. */
export function knownPrompts(prompts: PromptAnswer[]): PromptAnswer[] {
  return prompts.filter((entry) => promptText(entry.prompt) !== null && hasVisibleText(entry.answer));
}

/** "Add an intro and at least 3 interests" style wording for a list of missing parts. */
export function joinMissing(missing: string[]) {
  if (missing.length <= 1) return missing.join('');
  return `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
}
