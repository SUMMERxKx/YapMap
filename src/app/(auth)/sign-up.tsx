// Email and password are separate questions. Supabase sends the code after the password.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Keyboard, Linking } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { AuthStep } from '@/components/ui/auth-step';
import { InfoNote } from '@/components/ui/info-note';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { LINKS } from '@/config/links';
import { PASSWORD_MIN_LENGTH } from '@/data/constants';
import { useOneAtATime } from '@/hooks/use-one-at-a-time';
import { errorMessage } from '@/lib/error-message';
import { passwordProblem } from '@/lib/password-problem';
import { signUp } from '@/state/store';

export default function SignUp() {
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canContinue = step === 'email' ? email.trim().includes('@') : password.length > 0;

  const clearErrors = () => {
    setProblem(null);
    setServerError(null);
  };

  const back = () => {
    if (creating) return;
    Keyboard.dismiss();
    clearErrors();
    if (step === 'password') setStep('email');
    else router.back();
  };

  useFocusEffect(
    useCallback(() => {
      if (step !== 'password') return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!creating) {
          Keyboard.dismiss();
          setProblem(null);
          setServerError(null);
          setStep('email');
        }
        return true;
      });
      return () => subscription.remove();
    }, [step, creating]),
  );

  const next = useOneAtATime(async () => {
    if (!canContinue) return;
    clearErrors();
    if (step === 'email') {
      Keyboard.dismiss();
      setStep('password');
      return;
    }
    // The existing show-password control replaces retyping; the same password rule applies.
    const rule = passwordProblem(password, password);
    if (rule) {
      setProblem(rule);
      return;
    }
    setCreating(true);
    try {
      const trimmedEmail = email.trim();
      const needsCode = await signUp(trimmedEmail, password);
      Keyboard.dismiss();
      if (needsCode) router.push({ pathname: '/verify', params: { email: trimmedEmail, purpose: 'signup' } });
    } catch (error) {
      setServerError(errorMessage(error, 'Something went wrong. Try again.'));
    } finally {
      setCreating(false);
    }
  });

  const agreement = (
    <AppText variant="caption" color="textSecondary" align="center">
      By tapping Next, you agree to Yap's{' '}
      <AppText
        variant="caption"
        color="greenText"
        accessibilityRole="link"
        onPress={() => Linking.openURL(LINKS.terms)}
      >
        Terms of Service
      </AppText>{' '}
      and{' '}
      <AppText variant="caption" color="greenText" accessibilityRole="link" onPress={() => router.push('/guidelines')}>
        Community Guidelines
      </AppText>
      , and confirm you've read our{' '}
      <AppText
        variant="caption"
        color="greenText"
        accessibilityRole="link"
        onPress={() => Linking.openURL(LINKS.privacy)}
      >
        Privacy Policy
      </AppText>
      .
    </AppText>
  );

  return (
    <AuthStep
      step={step === 'email' ? 1 : 2}
      title={step === 'email' ? "What's your email?" : 'Set a password'}
      onBack={back}
      onNext={next}
      disabled={!canContinue}
      loading={creating}
      agreement={step === 'password' ? agreement : undefined}
    >
      {step === 'email' ? (
        <TextField
          key="email"
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={next}
        />
      ) : (
        <PasswordField
          key="password"
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={next}
          error={problem}
          note={
            serverError ? (
              <InfoNote tone="danger" icon="alert-circle-outline">
                {serverError}
              </InfoNote>
            ) : undefined
          }
        />
      )}
      {step === 'email' && (
        <AppText variant="caption" color="textSecondary">
          We'll email you an 8-digit code after you choose a password.
        </AppText>
      )}
    </AuthStep>
  );
}
