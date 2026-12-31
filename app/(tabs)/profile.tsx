import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Avatar, Button, Card, Screen } from '@/components';
import { useAuth } from '@/features/auth/AuthProvider';
import { DayCard } from '@/features/household/DayCard';
import { dayKey, shiftDay, useHousehold } from '@/features/household/HouseholdProvider';
import { useSave } from '@/features/household/useSave';
import { colors, spacing } from '@/theme';

const LATER = ['Apple Health', 'Bevel', 'Garmin'];

export default function ProfileScreen() {
  const router = useRouter();
  const { profile, signOut, demoMode } = useAuth();
  const { me, logs, targets, ready, removeLog } = useHousehold();
  const [day, setDay] = useState(dayKey);
  const save = useSave();

  const today = dayKey();
  const mine = logs.filter((l) => l.user_id === me && l.eaten_on === day);
  const label = day === today ? 'Today' : day === shiftDay(today, -1) ? 'Yesterday' : day;

  return (
    <Screen scroll contentStyle={styles.page}>
      <View style={styles.header}>
        <Avatar name={profile?.displayName ?? 'You'} size={64} />
        <View style={styles.flex}>
          <AppText variant="heading">{profile?.displayName ?? 'You'}</AppText>
          <AppText color={colors.textMuted}>@{profile?.username ?? 'cook'}</AppText>
        </View>
      </View>

      <View style={styles.days}>
        <Arrow icon="chevron-back" label="Day before" disabled={day <= shiftDay(today, -14)} onPress={() => setDay(shiftDay(day, -1))} />
        <AppText variant="heading" center style={styles.flex}>{label}</AppText>
        <Arrow icon="chevron-forward" label="Next day" disabled={day >= today} onPress={() => setDay(shiftDay(day, 1))} />
      </View>

      {me && ready ? <DayCard person={{ id: me, name: profile?.displayName ?? 'You' }} day={day} /> : null}
      <Button label="Log food" onPress={() => router.push({ pathname: '/log', params: { day } })} />
      <Button
        label={targets.some((t) => t.user_id === me) ? 'Change my targets' : 'Set my targets'}
        variant="secondary"
        onPress={() => router.push('/targets')}
      />

      {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
      {mine.length ? (
        <Card padded={false}>
          {mine.map((l) => (
            <View key={l.id} style={styles.line}>
              <View style={styles.flex}>
                <AppText variant="bodyLarge">{l.name}</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {[l.meal[0].toUpperCase() + l.meal.slice(1), l.detail].filter(Boolean).join(', ')}
                </AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {Math.round(l.kcal)} cal, {Math.round(l.protein)}g protein, {Math.round(l.carbs)}g carbs, {Math.round(l.fat)}g fat
                </AppText>
              </View>
              <Arrow icon="trash-outline" label={`Delete ${l.name}`} onPress={() => void save.run(() => removeLog(l.id))} />
            </View>
          ))}
        </Card>
      ) : null}

      <AppText variant="caption" color={colors.textMuted}>
        Later: connecting {LATER.join(', ')}.
      </AppText>
      {demoMode ? (
        <AppText variant="caption" color={colors.textMuted}>
          Demo mode: everything here is sample data saved on this device only.
        </AppText>
      ) : null}
      <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
    </Screen>
  );
}

function Arrow({ icon, label, disabled, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.arrow, disabled && styles.dim]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.base, paddingBottom: 130 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginTop: spacing.lg },
  flex: { flex: 1, minWidth: 0 },
  days: { flexDirection: 'row', alignItems: 'center' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.25 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border },
});
