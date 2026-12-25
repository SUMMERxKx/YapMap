// The top of the Profile tab: your round photo, name and two actions, and the "Your Yap card"
// summary of what people nearby see first.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { TagList } from '@/components/ui/chip';
import { AnimatedPressable, useGuardedPress, usePressFeedback } from '@/components/ui/press-feedback';
import { promptText } from '@/data/constants';
import type { Profile } from '@/data/types';
import { displayName } from '@/lib/format-person';
import { photoSource } from '@/lib/photo-source';
import { knownPrompts, missingProfileParts } from '@/lib/profile-checks';
import { useTheme } from '@/theme';

type Props = {
  profile: Profile;
  onEdit: () => void;
  onPreview: () => void;
};

/** The round profile picture with a pencil that opens Edit profile. */
function Portrait({ profile, onEdit }: Pick<Props, 'profile' | 'onEdit'>) {
  const { colors, size } = useTheme();
  const press = usePressFeedback(colors.green, colors.greenPressed);
  const guarded = useGuardedPress(onEdit);
  const mainPhoto = profile.photos[0] ?? null;
  const diameter = size.avatarProfile;
  const badge = size.editBadge;
  const ring = size.avatarRing;

  return (
    <View>
      {/* The soft green ring, then a thin white border, then the photo. */}
      <View style={{ padding: ring, borderRadius: (diameter + ring * 2) / 2, backgroundColor: colors.greenSoft }}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={mainPhoto ? `Photo of ${profile.firstName}` : `No photo of ${profile.firstName} yet`}
          style={[
            styles.portrait,
            {
              width: diameter,
              height: diameter,
              borderRadius: diameter / 2,
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.surface,
            },
          ]}>
          {mainPhoto ? (
            <Image source={photoSource(mainPhoto)} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <Ionicons name="person-outline" size={size.iconHero} color={colors.textSecondary} />
          )}
        </View>
      </View>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Edit profile photo"
        onPress={guarded.onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        hitSlop={4}
        style={[
          styles.badge,
          { width: badge, height: badge, borderRadius: badge / 2, borderColor: colors.surface },
          press.style,
        ]}>
        <Ionicons name="pencil" size={size.iconSmall} color={colors.onGreen} />
      </AnimatedPressable>
    </View>
  );
}

/** Photo and name, then Edit profile and Preview side by side. */
export function ProfileIdentity({ profile, onEdit, onPreview }: Props) {
  const { spacing } = useTheme();
  return (
    <View style={[styles.identity, { gap: spacing.sm, paddingTop: spacing.sm }]}>
      <Portrait profile={profile} onEdit={onEdit} />
      <AppText variant="headline" align="center" accessibilityRole="header">
        {displayName(profile)}
      </AppText>
      <View style={[styles.actions, { gap: spacing.sm, paddingTop: spacing.xs }]}>
        <Button label="Edit profile" icon="create-outline" size="small" onPress={onEdit} style={styles.action} />
        <Button
          label="Preview"
          icon="eye-outline"
          size="small"
          variant="outline"
          accessibilityHint="Shows your profile as people nearby see it"
          onPress={onPreview}
          style={styles.action}
        />
      </View>
    </View>
  );
}

/**
 * A short summary of your profile: a photo, your intro, first prompt and interests, and whether
 * it's complete. Without prompts it suggests adding one (`onAddPrompt`), since they're optional.
 */
export function YapCard({ profile, onAddPrompt }: { profile: Profile; onAddPrompt?: () => void }) {
  const { colors, radius, size, spacing } = useTheme();
  const ready = missingProfileParts(profile).length === 0;
  // The second photo, so the card doesn't repeat the main photo above it.
  const photo = profile.photos[1] ?? profile.photos[0];
  const firstPrompt = knownPrompts(profile.prompts)[0];

  let badgeBackground = colors.greenSoft;
  let badgeText = colors.greenText;
  let badgeLabel = 'Ready';
  if (!ready) {
    badgeBackground = colors.warningSoft;
    badgeText = colors.warningText;
    badgeLabel = 'Incomplete';
  }

  return (
    <View
      style={[
        styles.card,
        { gap: spacing.lg, padding: spacing.lg, borderRadius: radius.panel, backgroundColor: colors.surface, borderColor: colors.border },
      ]}>
      <View style={styles.cardHeader}>
        <AppText variant="titleSmall" accessibilityRole="header">
          Your Yap card
        </AppText>
        <View style={{ backgroundColor: badgeBackground, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs }}>
          <AppText variant="labelMedium" style={{ color: badgeText }}>
            {badgeLabel}
          </AppText>
        </View>
      </View>

      <View style={[styles.cardBody, { gap: spacing.lg }]}>
        {photo && (
          <Image
            source={photoSource(photo)}
            accessibilityLabel={`Photo of ${profile.firstName}`}
            accessibilityRole="image"
            contentFit="cover"
            style={{ width: size.yapCardPhotoWidth, height: size.yapCardPhotoHeight, borderRadius: radius.tile, backgroundColor: colors.surfaceMuted }}
          />
        )}
        <View style={[styles.flex, { gap: spacing.xs }]}>
          <AppText variant="labelMedium" color="textSecondary">
            Intro
          </AppText>
          <AppText variant="bodyMedium">{profile.intro.trim() || 'No intro yet.'}</AppText>
          {firstPrompt && (
            <View style={{ gap: spacing.xs, paddingTop: spacing.sm }}>
              <AppText variant="labelMedium" color="textSecondary">
                {promptText(firstPrompt.prompt)}
              </AppText>
              <AppText variant="bodyMedium">{firstPrompt.answer}</AppText>
            </View>
          )}
          {!firstPrompt && onAddPrompt && (
            <View style={{ gap: spacing.xs, paddingTop: spacing.sm, alignItems: 'flex-start' }}>
              <AppText variant="caption" color="textSecondary">
                Prompts give people nearby an easy way to start a chat.
              </AppText>
              <Button
                label="Add a prompt"
                icon="add"
                variant="link"
                size="compact"
                onPress={onAddPrompt}
                accessibilityHint="Opens Edit profile"
              />
            </View>
          )}
        </View>
      </View>

      {profile.interests.length > 0 && (
        <View style={[styles.divider, { paddingTop: spacing.md, borderTopColor: colors.border }]}>
          <TagList labels={profile.interests} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  identity: { alignItems: 'center' },
  portrait: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2 },
  badge: { position: 'absolute', right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  actions: { flexDirection: 'row', alignSelf: 'stretch' },
  action: { flex: 1 },
  card: { borderWidth: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardBody: { flexDirection: 'row', alignItems: 'flex-start' },
  divider: { borderTopWidth: 1 },
});
