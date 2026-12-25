// When the phone checks in with the server while live. Pure, so it is easy to test.
//
// A check-in keeps the session going (the server ends one that goes 5 minutes without hearing
// from the phone) and carries the latest position, so the live square follows a person who walks
// somewhere new. The server keeps only 100 m squares and treats moves of 150 m or less as GPS
// wobble, so a check-in for every small step would change nothing.

/** A regular check-in, moved or not. Well inside the server's 5 minutes. */
export const CHECK_IN_EVERY_MS = 60 * 1000;

/** Walking this far since the last check-in sends one straight away. */
export const MOVED_CHECK_IN_METERS = 100;

/** The server counts check-ins closer together than this but moves nothing for them. */
export const MIN_CHECK_IN_GAP_MS = 20 * 1000;

export type LivePosition = { latitude: number; longitude: number; accuracy: number | null };

export type LastCheckIn = { at: number; position: LivePosition | null };

const EARTH_RADIUS_M = 6371000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** The distance between two positions in metres, along the earth's surface. */
export function metersBetween(a: LivePosition, b: LivePosition) {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether a new position is worth a check-in now, rather than at the next regular one. */
export function movedEnoughToCheckIn(last: LastCheckIn | null, position: LivePosition, now: number) {
  if (!last) return true;
  if (now - last.at < MIN_CHECK_IN_GAP_MS) return false;
  if (!last.position) return true; // the last check-in had no position at all
  return metersBetween(last.position, position) >= MOVED_CHECK_IN_METERS;
}

/** Whether the regular check-in is due. */
export function checkInDue(last: LastCheckIn | null, now: number) {
  return !last || now - last.at >= CHECK_IN_EVERY_MS;
}
