import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Card } from '@/components/ui/card';
import { PromptCard } from '@/components/profile/prompts';
import { InterestList } from '@/components/ui/chip';
import { Skeleton, SkeletonBlock } from '@/components/ui/skeleton';
import type { NearbyPerson } from '@/data/types';
import { usePersonPhotos } from '@/hooks/use-person-photos';
import { displayName, genderLabel } from '@/lib/format-person';
import { photoSource } from '@/lib/photo-source';
import { knownPrompts } from '@/lib/profile-checks';
import { useTheme } from '@/theme';

/** A full-width portrait. Only pass display URLs from the existing photo signing path. */
function ProfilePhoto({ uri, name, index = 0 }: { uri: string | null; name: string; index?: number }) {
  const { colors, radius, size, spacing } = useTheme();
  const photoStyle = [styles.photo, { borderRadius: radius.lg, backgroundColor: colors.surfaceMuted }];

  if (uri) {
    return (
      <Image
        source={photoSource(uri)}
        accessibilityLabel={`Photo ${index + 1} of ${name}`}
        accessibilityRole="image"
        style={photoStyle}
        contentFit="cover"
        transition={150}
      />
    );
  }

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`No photo of ${name} yet`}
      style={[photoStyle, styles.emptyPhoto, { gap: spacing.md }]}>
      <Ionicons name="person-outline" size={size.iconHero} color={colors.textSecondary} />
      <AppText color="textSecondary">No photo yet</AppText>
    </View>
  );
}

/** Shared by the self-view and the public preview, including gender visibility. */
export function ProfileHero({
  person,
  photo = person.photoUri ?? person.photos[0] ?? null,
}: {
  person: NearbyPerson;
  photo?: string | null;
}) {
  const { spacing } = useTheme();
  const gender = genderLabel(person.gender);
  return (
    <View style={{ gap: spacing.lg }}>
      <ProfilePhoto uri={photo} name={person.firstName} />
      <View style={{ gap: spacing.xs }}>
        <AppText variant="title" accessibilityRole="header">
          {displayName(person)}
        </AppText>
        {gender !== null && <AppText color="textSecondary">{gender}</AppText>}
      </View>
    </View>
  );
}

/** Photo-first profile story. Storage paths never become image sources here. */
export function PersonProfile({ person }: { person: NearbyPerson }) {
  const { layout, spacing } = useTheme();
  // Every photo, main first, once signed. Until then the main photo from the list alone.
  const signedPhotos = usePersonPhotos(person);
  const photos = [
    ...new Set((signedPhotos.length > 0 ? signedPhotos : [person.photoUri]).filter((uri): uri is string => Boolean(uri))),
  ];
  const photo = (index: number) =>
    photos[index] && (
      <ProfilePhoto key={photos[index]} uri={photos[index]} name={person.firstName} index={index} />
    );
  const prompts = knownPrompts(person.prompts);
  const prompt = (index: number) => prompts[index] && <PromptCard entry={prompts[index]} />;

  return (
    <View style={{ gap: layout.sectionGap }}>
      <ProfileHero person={person} photo={photos[0] ?? null} />

      {person.note.trim() !== '' && (
        <Card style={{ gap: spacing.sm }}>
          <AppText variant="label" color="greenText">
            WHILE I'M LIVE
          </AppText>
          <AppText variant="heading">{person.note}</AppText>
        </Card>
      )}

      {person.intro.trim() !== '' && (
        <Card style={{ gap: spacing.sm }}>
          <AppText variant="label" color="textSecondary">
            A LITTLE ABOUT ME
          </AppText>
          <AppText variant="heading">{person.intro}</AppText>
        </Card>
      )}

      {photo(1)}

      {prompt(0)}

      {person.interests.length > 0 && (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="label" color="textSecondary">
            THINGS I ENJOY
          </AppText>
          <InterestList interests={person.interests} />
        </Card>
      )}

      {photo(2)}

      {prompt(1)}

      {photo(3)}

      {prompt(2)}

      {photos.slice(4).map((_, index) => photo(index + 4))}
    </View>
  );
}

export function PersonProfileSkeleton() {
  const { layout, radius, spacing } = useTheme();
  return (
    <Skeleton style={{ gap: layout.sectionGap }}>
      <SkeletonBlock width="100%" height={350} radius={radius.lg} />
      <View style={{ gap: spacing.sm }}>
        <SkeletonBlock width="60%" height={34} />
        <SkeletonBlock width="30%" height={20} />
      </View>
      <SkeletonBlock width="100%" height={120} radius={radius.lg} />
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 5 },
  emptyPhoto: { alignItems: 'center', justifyContent: 'center' },
});
