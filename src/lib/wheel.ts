// The arithmetic behind the scroll wheel in src/components/ui/wheel-picker.tsx. No React in
// here, so it's trivial to test. Each function is a worklet, so the wheel's animation can run it
// on the UI thread while the rest of the app calls it as plain JavaScript.

/** The row nearest the middle of the wheel for a scroll offset, kept inside the list. */
export function wheelIndexAt(offset: number, rowHeight: number, count: number) {
  'worklet';
  if (count <= 0 || !(rowHeight > 0) || !Number.isFinite(offset)) return 0;
  const index = Math.round(offset / rowHeight);
  return Math.min(Math.max(index, 0), count - 1);
}

export type WheelTuning = {
  tiltDeg: number; // the tilt of a row one step from the middle
  shrink: number; // how much smaller each step from the middle is drawn
  fade: readonly number[]; // opacity at 0, 1, 2 ... steps from the middle
};

/**
 * How a row is drawn when it is `distance` rows from the middle: negative above it, positive
 * below, fractions while the wheel moves. Rows tilt away as if printed on a drum, shrink a
 * little and fade. With reduced motion on they stay flat and only fade.
 */
export function wheelRowLook(distance: number, reduceMotion: boolean, tuning: WheelTuning) {
  'worklet';
  const { fade, shrink, tiltDeg } = tuning;
  const farthest = Math.max(fade.length - 1, 0);
  const signed = Math.min(Math.max(distance, -farthest), farthest);
  const steps = Math.abs(signed);

  // Fade in a straight line between the opacities for the whole steps either side.
  const below = Math.floor(steps);
  const above = Math.min(below + 1, farthest);
  const start = fade[below] ?? 1;
  const end = fade[above] ?? start;
  const opacity = start + (end - start) * (steps - below);

  if (reduceMotion) return { opacity, rotateXDeg: 0, scale: 1 };
  // A row above the middle leans back at the top, a row below leans back at the bottom.
  return { opacity, rotateXDeg: -signed * tiltDeg, scale: 1 - steps * shrink };
}
