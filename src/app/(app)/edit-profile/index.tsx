// Edit profile: photos, the about-you rows, prompts and interests, with a preview of how people
// nearby will see the changes. Done checks the same rules as setup and saves everything at once.

import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { EditTopBar } from '@/components/profile/edit-top-bar';
import { PersonProfile } from '@/components/profile/person-profile';
import { PhotoGrid } from '@/components/profile/photo-grid';
import { PromptEditor } from '@/components/profile/prompts';
import { AppText } from '@/components/ui/app-text';
import { Tag } from '@/components/ui/chip';
import { DetailRow, ListGroup } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { INTEREST_RANGE, PHOTO_RANGE, PROMPT_RANGE } from '@/data/constants';
import { errorMessage } from '@/lib/error-message';
import { asSeenByOthers, displayName, genderLabel } from '@/lib/format-person';
import { joinMissing, missingProfileParts } from '@/lib/profile-checks';
import { useProfileDraft, type ProfileDraft } from '@/state/profile-draft';
import { saveProfile, useStore } from '@/state/store';
import { useTheme } from '@/theme';

type Mode = 'edit' | 'preview';

const NOT_SET = 'Not set';

/** "Man · Shown on profile", "Man · Hidden", or "Prefer not to say". */
function genderSummary(draft: ProfileDraft) {
  if (!draft.gender) return NOT_SET;
  if (draft.gender === 'prefer-not') return 'Prefer not to say';
  const label = genderLabel(draft.gender) ?? NOT_SET;
  return `${label} · ${draft.showGender ? 'Shown on profile' : 'Hidden'}`;
}

function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.sectionTitle}>
      <AppText variant="titleSmall" accessibilityRole="header">
        {title}
      </AppText>
      {Boolean(detail) && (
        <AppText variant="labelMedium" color="textSecondary">
          {detail}
        </AppText>
      )}
    </View>
  );
}

export default function EditProfile() {
  const { colors, layout, radius, size, spacing } = useTheme();
  const profile = useStore((state) => state.profile);
  // While you're live, people nearby also see your note, so the preview shows it too.
  const note = useStore((state) => state.availability?.note ?? '');
  const { draft, update } = useProfileDraft();
  const [mode, setMode] = useState<Mode>('edit');

  const save = async () => {
    // The 18+ confirmation isn't shown here, so keep the answer from setup.
    const isAdult = profile?.isAdult ?? draft.isAdult;
    const values = { ...draft, isAdult };
    const missing = missingProfileParts(values);
    if (missing.length > 0 || !values.gender) {
      Alert.alert('Almost there', `Add ${joinMissing(missing)} to save.`);
      return;
    }
    try {
      await saveProfile({
        ...values,
        gender: values.gender,
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        intro: values.intro.trim(),
      });
      router.back();
    } catch (error) {
      Alert.alert('Could not save', errorMessage(error, 'Try again.'));
    }
  };

  const preview = asSeenByOthers(
    { ...draft, id: profile?.id ?? '', gender: draft.gender ?? 'prefer-not' },
    note,
  );

  return (
    <Screen
      scroll
      header={
        <EditTopBar
          title={draft.firstName.trim() || 'Edit profile'}
          onDone={save}
          doneHint="Saves your profile"
        />
      }>
      <SegmentedControl
        label="Profile mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'edit', label: 'Edit' },
          { value: 'preview', label: 'Preview' },
        ]}
      />

      {mode === 'preview' ? (
        <View style={{ gap: spacing.lg }}>
          <AppText color="textSecondary">This is how people nearby will see you once you tap Done.</AppText>
          <PersonProfile person={preview} />
        </View>
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          <View style={{ gap: spacing.sm }}>
            <SectionTitle title="My photos" detail={`${draft.photos.length} of ${PHOTO_RANGE.max}`} />
            <PhotoGrid photos={draft.photos} onChange={(photos) => update({ photos })} />
            <AppText variant="caption" color="textSecondary">
              The first photo is your main one. Tap a photo to make it your main photo.
            </AppText>
          </View>

          <View style={{ gap: spacing.sm }}>
            <SectionTitle title="About you" />
            <ListGroup corners="panel">
              <DetailRow
                label="Name"
                value={displayName(draft).trim() || NOT_SET}
                onPress={() => router.push('/edit-profile/name')}
              />
              <DetailRow label="Gender" value={genderSummary(draft)} onPress={() => router.push('/edit-profile/gender')} />
              <DetailRow
                label="Intro"
                value={draft.intro.trim() || NOT_SET}
                onPress={() => router.push('/edit-profile/intro')}
                last
              />
            </ListGroup>
          </View>

          <View style={{ gap: spacing.sm }}>
            <SectionTitle title="Prompts" detail={`${draft.prompts.length} of ${PROMPT_RANGE.max}`} />
            <PromptEditor prompts={draft.prompts} flow="edit-profile" showCount={false} />
          </View>

          <View style={{ gap: spacing.sm }}>
            <SectionTitle title="Interests" detail={`${draft.interests.length} of ${INTEREST_RANGE.max} picked`} />
            <View
              style={[
                styles.interests,
                {
                  gap: spacing.sm,
                  padding: spacing.lg,
                  borderRadius: radius.panel,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}>
              {draft.interests.map((interest) => (
                <Tag key={interest} label={interest} tone="solid" />
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit interests"
                hitSlop={10}
                onPress={() => router.push('/edit-profile/interests')}
                style={({ pressed }) => [
                  styles.editChip,
                  {
                    gap: spacing.xs,
                    paddingHorizontal: spacing.lg,
                    borderRadius: radius.pill,
                    borderColor: colors.border,
                    backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
                  },
                ]}>
                <Ionicons name="add" size={size.iconSmall} color={colors.textPrimary} />
                <AppText variant="labelMedium">Edit</AppText>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  interests: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 1 },
  editChip: { flexDirection: 'row', alignItems: 'center', minHeight: 24, borderWidth: 1 },
});
