// The phone's clock can be wrong: set by hand, or minutes off after a long time without a
// network. Every deadline the app counts down to (a live session, a say-hi request) comes
// from the server, so it is compared with serverNow(): the phone's clock corrected by how far
// it was off the last time the server said what time it was (my_status sends its clock).

let offsetMs = 0;

/** The current time on the server's clock, in milliseconds, as best we know it. */
export function serverNow() {
  return Date.now() + offsetMs;
}

/**
 * Remember how far the phone's clock is off. `sentAt` and `receivedAt` are the phone's clock
 * just before and after the request; the server's answer is taken as halfway between them.
 * The offset is kept to whole milliseconds: times built from serverNow() are sent to the server
 * as bigints (create_event's starts_at_ms), which refuse a fraction.
 */
export function syncServerClock(serverTimeMs: number, sentAt: number, receivedAt: number) {
  offsetMs = Math.round(serverTimeMs - (sentAt + receivedAt) / 2);
}

/** A time on the server's clock, as the phone's clock shows it. For showing times of day. */
export function toPhoneTime(serverTimeMs: number) {
  return serverTimeMs - offsetMs;
}
