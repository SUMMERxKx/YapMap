// How long to stay live, in Live preferences and the last step of profile setup: a scroll wheel
// of 5 to 60 minutes in 5-minute steps, with "min" beside the chosen length.

import { LIVE_MINUTES } from '@/data/constants';
import { clampLiveMinutes, liveMinuteChoices } from '@/lib/live-duration';

import { WheelPicker, type WheelOption } from '@/components/ui/wheel-picker';

type Props = { value: number; onChange: (value: number) => void };

const OPTIONS: WheelOption<number>[] = liveMinuteChoices().map((minutes) => ({
  value: minutes,
  label: String(minutes),
  spoken: `${minutes} minutes`,
}));

const HINT = `From ${LIVE_MINUTES.min} to ${LIVE_MINUTES.max} minutes, in ${LIVE_MINUTES.step}-minute steps.`;

export function DurationPicker({ value, onChange }: Props) {
  // A saved length that isn't on the wheel (such as an older 120) shows as the nearest one.
  return (
    <WheelPicker label="Duration" options={OPTIONS} value={clampLiveMinutes(value)} onChange={onChange} unit="min" hint={HINT} />
  );
}
