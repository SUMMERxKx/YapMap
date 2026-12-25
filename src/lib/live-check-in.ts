// When the phone checks in with the server while live. Pure, so it is easy to test.
//
// A check-in keeps the session going (the server ends one that goes 5 minutes without hearing
// from the phone) and carries the latest position, so the live square follows a person who walks
// somewhere new.

/** How often the phone checks in. Well inside the server's 5 minutes. */
export const CHECK_IN_EVERY_MS = 60 * 1000;

export type LivePosition = { latitude: number; longitude: number; accuracy: number | null };

/** Whether a check-in is due. `lastAt` is when the last one was sent, null before the first. */
export function checkInDue(lastAt: number | null, now: number) {
  return lastAt === null || now - lastAt >= CHECK_IN_EVERY_MS;
}
