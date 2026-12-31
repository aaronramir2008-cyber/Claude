import type { ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';

import { AppText, Button, Card } from '@/components';
import { colors, spacing } from '@/theme';
import { useHousehold } from './HouseholdProvider';

/** Shows its children once there is a household to read from. */
export function NeedHousehold({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { household, ready, offline, refresh } = useHousehold();
  if (household) return <>{children}</>;
  if (!ready && !offline) return <ActivityIndicator color={colors.primary} />;
  return (
    <Card style={{ gap: spacing.base }}>
      <AppText variant="heading">{offline ? "Can't reach Mesā" : 'Set up your household'}</AppText>
      <AppText color={colors.textMuted}>
        {offline
          ? 'Check your connection, then try again.'
          : 'The pantry and recipes are shared, so start a household or join one with a code.'}
      </AppText>
      {offline ? (
        <Button label="Try again" onPress={() => void refresh()} />
      ) : (
        <Button label="Set it up" onPress={() => router.push('/(tabs)/friends')} />
      )}
    </Card>
  );
}
