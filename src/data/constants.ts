// Fixed lists, limits and timings the app uses. The server enforces the same limits.

import type { Gender, PromptId, ReportReason } from './types';

export const GENDERS: { value: Gender; label: string }[] = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'non-binary', label: 'Non-binary' },
  { value: 'prefer-not', label: 'Prefer not to say' },
];

export const INTERESTS = [
  'Coffee', 'Books', 'Music', 'Movies', 'TV shows', 'Gaming', 'Tech', 'Startups',
  'Design', 'Art', 'Photography', 'Writing', 'Science', 'History', 'Philosophy', 'Languages',
  'Travel', 'Food', 'Cooking', 'Fitness', 'Running', 'Hiking', 'Yoga', 'Sports',
  'Board games', 'Anime', 'Podcasts', 'Fashion', 'Volunteering', 'Pets', 'Nature', 'Comedy',
] as const;

/**
 * The kinds of event a host can pick; the first is the default. This is the one table that
 * turns an event's stored value into its icon:
 * - value: what the events table stores. These emoji were shown on screen before the app had
 *   icons, so existing rows keep working; the database default is the first one.
 * - name: what screen readers say, and the label under each icon in the picker.
 * - icon: the Ionicons glyph drawn in the event's badge.
 */
export const EVENT_CATEGORIES = [
  { value: '☕', name: 'Coffee', icon: 'cafe' },
  { value: '🍕', name: 'Food', icon: 'pizza' },
  { value: '🎲', name: 'Games', icon: 'dice' },
  { value: '📚', name: 'Study', icon: 'library' },
  { value: '💻', name: 'Coding', icon: 'laptop' },
  { value: '🏀', name: 'Sports', icon: 'basketball' },
  { value: '🎸', name: 'Music', icon: 'musical-notes' },
  { value: '🚶', name: 'Walk', icon: 'walk' },
  { value: '🧘', name: 'Yoga', icon: 'flower' },
  { value: '🎬', name: 'Movies', icon: 'film' },
  { value: '🎨', name: 'Art', icon: 'color-palette' },
  { value: '🍻', name: 'Drinks', icon: 'beer' },
] as const;

/** Shown for a stored value that isn't in EVENT_CATEGORIES, e.g. one added by a newer app. */
export const EVENT_CATEGORY_FALLBACK = { name: 'Event', icon: 'calendar' } as const;

/** Events can be planned at most this far ahead. */
export const EVENT_MAX_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How far around you the map looks for events, in km. The server never goes beyond 50 km.
 * The smallest choice is 1 km, since a 0 km circle would never show an event.
 */
export const EVENT_RADIUS_KM = { min: 1, max: 50, default: 10 } as const;

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'inappropriate-photo', label: 'Inappropriate photo' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'unsafe', label: 'Made me feel unsafe' },
  { value: 'spam-or-fake', label: 'Spam or fake account' },
  { value: 'under-18', label: 'Under 18' },
  { value: 'other', label: 'Other' },
];

/**
 * How long someone can stay live, in minutes: 5 to 60, picked in 5-minute steps.
 * The server (go_green) accepts any whole number of minutes in this range.
 */
export const LIVE_MINUTES = { min: 5, max: 60, step: 5, default: 30 } as const;

export const NEARBY_REFRESH_MS = 20 * 1000;

/** Maximum lengths, in characters. */
export const LIMITS = {
  intro: 300,
  note: 60,
  firstName: 30,
  lastName: 30,
  message: 1000,
  eventTitle: 60,
  eventDescription: 200,
  reportDetails: 500,
  promptAnswer: 150,
} as const;

export const INTEREST_RANGE = { min: 3, max: 5 } as const;
/** How many photos a profile has, counting the main photo (the first). */
export const PHOTO_RANGE = { min: 3, max: 6 } as const;

/**
 * How many prompts a profile answers. They are optional for everyone: sign-up recommends them and
 * can be skipped. The server holds the same range in private.valid_prompts.
 */
export const PROMPT_RANGE = { min: 0, max: 3 } as const;

/** The sections the prompt list is grouped into, in the order the picker shows them. */
export const PROMPT_SECTIONS = ['Conversation starters', 'Right now', 'Around here', 'About me', 'Say hi'] as const;

/**
 * The prompts a person can answer. `id` is what the profile stores, so the wording can change
 * without touching anyone's answer. The server keeps the same ids (private.prompt_ids), so a new
 * prompt also needs a migration.
 */
export const PROMPTS = [
  { id: 'ask-me-about', section: 'Conversation starters', text: 'Ask me about' },
  { id: 'talk-for-hours', section: 'Conversation starters', text: 'I could talk for hours about' },
  { id: 'hot-take', section: 'Conversation starters', text: 'A hot take I will happily defend' },
  { id: 'teach-me', section: 'Conversation starters', text: 'Teach me something about' },
  { id: 'settle-debate', section: 'Conversation starters', text: "Let's settle this debate" },
  { id: 'working-on', section: 'Right now', text: "What I'm working on these days" },
  { id: 'learning-now', section: 'Right now', text: "Something I'm learning right now" },
  { id: 'reading-watching', section: 'Right now', text: 'Currently reading, watching or listening to' },
  { id: 'latest-obsession', section: 'Right now', text: 'My latest obsession' },
  { id: 'best-of-week', section: 'Right now', text: 'The best part of my week so far' },
  { id: 'go-to-spot', section: 'Around here', text: 'My go-to spot around here' },
  { id: 'best-coffee', section: 'Around here', text: 'The best coffee near here is' },
  { id: 'hidden-gem', section: 'Around here', text: 'A hidden gem in this city' },
  { id: 'perfect-afternoon', section: 'Around here', text: 'My idea of a perfect afternoon' },
  { id: 'fun-fact', section: 'About me', text: "A fun fact most people don't know about me" },
  { id: 'weirdly-good', section: 'About me', text: "I'm weirdly good at" },
  { id: 'small-joys', section: 'About me', text: 'A small thing that makes my day' },
  { id: 'bucket-list', section: 'About me', text: 'Next on my bucket list' },
  { id: 'friends-say', section: 'About me', text: "My friends would say I'm" },
  { id: 'say-hi-if', section: 'Say hi', text: 'Say hi if you' },
  { id: 'easy-opener', section: 'Say hi', text: 'The easiest way to start a chat with me' },
  { id: 'never-tired', section: 'Say hi', text: 'A question I never get tired of answering' },
] as const satisfies readonly { id: string; section: (typeof PROMPT_SECTIONS)[number]; text: string }[];

/** The wording of a prompt, or null for an id this build doesn't know (e.g. from a newer app). */
export function promptText(id: PromptId | string): string | null {
  return PROMPTS.find((prompt) => prompt.id === id)?.text ?? null;
}

/** Shortest password allowed. Match it in Supabase: Authentication -> Sign In / Providers -> Email. */
export const PASSWORD_MIN_LENGTH = 8;
