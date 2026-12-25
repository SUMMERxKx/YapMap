import { DurationPicker } from '@/components/live/duration-picker';
import { FormSection } from '@/components/ui/form-section';
import { InfoNote } from '@/components/ui/info-note';
import { TextField } from '@/components/ui/text-field';
import { LIMITS } from '@/data/constants';
import type { LivePreferences } from '@/state/saved-prefs';

type Props = {
  value: LivePreferences;
  onChange: (value: LivePreferences) => void;
};

export function LivePreferencesFields({ value, onChange }: Props) {
  return (
    <>
      <FormSection label="Duration">
        <DurationPicker value={value.minutes} onChange={(minutes) => onChange({ ...value, minutes })} />
      </FormSection>
      <TextField
        label="Note (optional)"
        value={value.note}
        onChangeText={(note) => onChange({ ...value, note })}
        maxLength={LIMITS.note}
        showCounter
        placeholder="e.g. Here till 4, happy to talk about anything"
      />
      <InfoNote tone="green" icon="shield-checkmark-outline" title="About your location.">
        Yap uses your location to find people live near you and show nearby events. While you're live, Yap keeps
        updating your area in the background until you go offline or your time runs out. Personal location pins and distance are not shown. Nearby presence and meeting information you write can
        reveal that you're close by. When you stop, only the area of about 100 m you were last in is kept.
      </InfoNote>
    </>
  );
}
