// Your photo, editing shortcuts, and a preview using the same profile story others see.

import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button, IconButton } from '@/components/ui/button';
import { ListGroup, ListRow } from '@/components/ui/list-row';
import { PersonProfile, ProfileHero } from '@/components/profile/person-profile';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { asSeenByOthers } from '@/lib/format-person';
import { useStore } from '@/state/store';
import { useTheme } from '@/theme';

export default function Profile() {
  const { layout, spacing } = useTheme();
  const [preview, setPreview] = useState(false);
  const profile = useStore((state) => state.profile);
  // While you're live, people nearby also see your note.
  const note = useStore((state) => state.availability?.note ?? '');
  const person = profile ? asSeenByOthers(profile, note) : null;
  const edit = () => router.push('/edit-profile');

  return (
    <Screen scroll edges={['top']}>
      <TopBar
        leading={
          preview ? (
            <IconButton icon="arrow-back" label="Back to my profile" onPress={() => setPreview(false)} />
          ) : undefined
        }
        trailing={
          <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
        }>
        <AppText variant="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>
          {preview ? 'Profile preview' : 'My profile'}
        </AppText>
      </TopBar>

      {preview && person ? (
        <>
          <AppText color="textSecondary">This is how people nearby see you.</AppText>
          <PersonProfile person={person} />
          <Button label="Edit profile" icon="create-outline" onPress={edit} />
        </>
      ) : (
        <View style={{ gap: layout.sectionGap }}>
          {person && <ProfileHero person={person} />}
          <View style={{ gap: spacing.sm }}>
            <Button label="Edit profile" icon="create-outline" onPress={edit} />
            {person && (
              <Button
                label="Preview profile"
                icon="eye-outline"
                variant="secondary"
                onPress={() => setPreview(true)}
              />
            )}
          </View>
          <ListGroup>
            <ListRow label="Photos" onPress={edit} />
            <ListRow label="Interests" onPress={edit} />
            <ListRow label="Settings" onPress={() => router.push('/settings')} last />
          </ListGroup>
        </View>
      )}
    </Screen>
  );
}
