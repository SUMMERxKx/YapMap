// What a profile still needs before it can be saved, and how many photos it has. The same
// rules drive Done on Edit profile and the Ready badge on the Profile tab; the server enforces
// them too.

import { INTEREST_RANGE, PHOTO_RANGE } from '@/data/constants';
import type { Profile } from '@/data/types';
import { hasVisibleText } from '@/lib/clean-text';

type ProfileParts = Pick<
  Profile,
  'photoUri' | 'photos' | 'firstName' | 'intro' | 'interests' | 'isAdult'
> & { gender: Profile['gender'] | null };

/** The most photos a profile can have: the profile picture plus the extra photos. */
export const PHOTO_TOTAL = 1 + PHOTO_RANGE.max;

/** Everything still needed, in the order the editor shows it, e.g. ["an intro"]. */
export function missingProfileParts(values: ProfileParts): string[] {
  const missing: string[] = [];
  if (!values.photoUri) missing.push('a profile picture');
  if (values.photos.length < PHOTO_RANGE.min) missing.push(`at least ${PHOTO_RANGE.min} more photos`);
  if (!hasVisibleText(values.firstName)) missing.push('your first name');
  if (!values.gender) missing.push('your gender');
  if (!hasVisibleText(values.intro)) missing.push('an intro');
  if (values.interests.length < INTEREST_RANGE.min) missing.push(`at least ${INTEREST_RANGE.min} interests`);
  if (!values.isAdult) missing.push('confirmation that you are 18 or older');
  return missing;
}

/** How many photos a profile has, counting the profile picture. */
export function photoCount(values: Pick<Profile, 'photoUri' | 'photos'>) {
  let count = values.photos.length;
  if (values.photoUri) {
    count += 1;
  }
  return count;
}

/** "Add an intro and at least 3 interests" style wording for a list of missing parts. */
export function joinMissing(missing: string[]) {
  if (missing.length <= 1) return missing.join('');
  return `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
}
