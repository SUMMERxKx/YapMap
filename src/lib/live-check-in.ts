// When the phone checks in with the server while live. Pure, so it is easy to test.
//
// A check-in keeps the session going (the server ends one that goes 5 minutes without hearing
// from the phone) and carries the latest position, so the live square follows a person who walks
// somewhere new. A position the phone is not sure of is left out: the check-in still counts and
// the square stays where it was.

/** How often the phone checks in. Well inside the server's 5 minutes. */
export const CHECK_IN_EVERY_MS = 60 * 1000;

export type LivePosition = { latitude: number; longitude: number; accuracy: number | null };

/**
 * A position goes with a check-in, and so can move the live square, only when the phone says it
 * is this accurate or better. The same 150 m the server allows for normal location wobble.
 */
export const MOVE_ACCURACY_M = 150;

export type AccuratePosition = LivePosition & { accuracy: number };

/** Whether `position` may go with a check-in. No accuracy, or an invalid (negative) one, is a no. */
export function accurateEnough(position: LivePosition | null): position is AccuratePosition {
  const accuracy = position?.accuracy ?? null;
  return accuracy !== null && accuracy >= 0 && accuracy <= MOVE_ACCURACY_M;
}

/**
 * Whether a check-in is due. `lastAt` is when the last one was sent, null before the first. The
 * clock can be set back while live (the phone's, or its correction to the server's), and then
 * one is due at once.
 */
export function checkInDue(lastAt: number | null, now: number) {
  return lastAt === null || now < lastAt || now - lastAt >= CHECK_IN_EVERY_MS;
}
