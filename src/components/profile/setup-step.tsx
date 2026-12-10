import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { StepHeader } from '@/components/ui/auth-step';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';

type Props = {
  step: number; // 1-based
  total: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  nextLabel?: string;
  canContinue: boolean;
  onNext: () => void;
  loading?: boolean;
};

/** One question per screen, in the same compact scaffold as the account steps, so Next stays above the keyboard. */
export function SetupStep({
  step,
  total,
  title,
  subtitle,
  children,
  nextLabel = 'Next',
  canContinue,
  onNext,
  loading,
}: Props) {
  const { spacing } = useTheme();

  return (
    <Screen
      compact
      scroll
      footer={<Button label={nextLabel} onPress={onNext} disabled={!canContinue} loading={loading} />}>
      <StepHeader step={step} total={total} label="Profile setup" />
      <ScreenHeader title={title} subtitle={subtitle} />
      <View style={{ gap: spacing.lg }}>{children}</View>
    </Screen>
  );
}
