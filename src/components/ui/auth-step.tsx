import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button, IconButton } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TopBar } from '@/components/ui/top-bar';
import { useTheme } from '@/theme';

export function AuthStepHeader({ step, onBack = () => router.back() }: { step: number; onBack?: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <TopBar
      leading={<IconButton icon="arrow-back" label="Back" onPress={onBack} />}
      trailing={
        <AppText variant="caption" color="textSecondary">
          {step}/4
        </AppText>
      }
    >
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`Account setup, step ${step} of 4`}
        accessibilityValue={{ min: 0, max: 4, now: step }}
        style={{ flex: 1, height: 6, backgroundColor: colors.surfaceMuted, borderRadius: radius.pill }}
      >
        <View style={{ width: `${step * 25}%`, height: 6, backgroundColor: colors.green, borderRadius: radius.pill }} />
      </View>
    </TopBar>
  );
}

type Props = {
  step: number;
  title: string;
  children: ReactNode;
  onBack?: () => void;
  onNext: () => void | Promise<unknown>;
  disabled?: boolean;
  loading?: boolean;
  agreement?: ReactNode;
};

/** The agreement and Next stay outside the scrolling question, above the keyboard. */
export function AuthStep({ step, title, children, onBack, onNext, disabled, loading, agreement }: Props) {
  return (
    <Screen
      compact
      scroll
      footer={
        <>
          {agreement}
          <Button label="Next" onPress={onNext} disabled={disabled} loading={loading} />
        </>
      }
    >
      <AuthStepHeader step={step} onBack={onBack} />
      <ScreenHeader title={title} />
      {children}
    </Screen>
  );
}
