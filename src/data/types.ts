// The shapes of the data the app works with. Fixed lists and limits live in
// constants.ts; name helpers live in src/lib/format-person.ts.

export type Gender = 'woman' | 'man' | 'non-binary' | 'prefer-not';

export type Profile = {
  id: string;
  firstName: string;
  lastName: string; // empty when omitted; only the initial is shown to other people
  gender: Gender;
  showGender: boolean; // when false, other people don't see gender
  intro: string; // max 300 characters
  interests: string[]; // 3 to 5 from INTERESTS
  photoUri: string | null; // profile picture
  photos: string[]; // more photos, 4 to 6
  isAdult: boolean;
};

// What the server's `nearby` function returns: people, never positions or distances.
export type NearbyPerson = {
  id: string;
  firstName: string;
  lastName: string; // empty when there is none, or from a server that only sends lastInitial
  lastInitial: string;
  gender: Gender | null; // null when hidden ("Prefer not to say" or the toggle is off)
  intro: string;
  interests: string[];
  photoUri: string | null; // profile picture
  thumbUri: string | null; // a small copy of it for small avatars; null for older photos
  photos: string[]; // more photos as display URLs; empty until signed from photoPaths
  photoPaths: string[]; // storage paths of those photos, signed when the profile is opened
  note: string; // their optional note while live
};

export type Availability = {
  minutes: number; // LIVE_MINUTES.min to LIVE_MINUTES.max
  note: string; // optional, max 60 characters, shown to people nearby while live
  startedAt: number;
  expiresAt: number;
};

export type OutgoingRequest = {
  id: string;
  to: NearbyPerson;
  expiresAt: number;
  // Declines and expiries both become 'not-this-time', so the sender can't tell them apart.
  status: 'pending' | 'accepted' | 'not-this-time';
};

export type IncomingRequest = {
  id: string;
  from: NearbyPerson;
  expiresAt: number;
};

export type Message = {
  id: string;
  senderId: string; // 'me' for your own messages
  senderName: string;
  text: string;
  sentAt: number;
};

/** A 1:1 chat that opens when a request is accepted — you and your yap partner. */
export type ChatSession = {
  id: string;
  other: NearbyPerson;
  status: 'active' | 'other-cancelled';
  messages: Message[];
};

/** An event someone put on the map. Its location is the place the host chose, never anyone's live position. */
export type MapEvent = {
  id: string;
  emoji: string; // the event's category value; see EVENT_CATEGORIES for its icon and name
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  startsAt: number;
  host: { id: string; firstName: string; lastName: string; lastInitial: string; photoUri: string | null };
  memberCount: number;
  joined: boolean;
  messages: Message[];
};

export type ReportReason =
  | 'inappropriate-photo'
  | 'harassment'
  | 'unsafe'
  | 'spam-or-fake'
  | 'under-18'
  | 'other';

/**
 * What a report is about besides the person: one message, one event, or the say-hi or chat it came
 * from. Only ids go to the server, which copies the content itself from the real rows.
 */
export type ReportContext = { messageId?: string; eventId?: string; requestId?: string };
