import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppText, Button, Card, Screen, TextField } from '@/components';
import { DayCard } from '@/features/household/DayCard';
import { dayKey, useHousehold } from '@/features/household/HouseholdProvider';
import { useSave } from '@/features/household/useSave';
import { colors, fonts, spacing } from '@/theme';

/** Your household: who's in it, today's numbers, and the code to join. */
export default function CrewScreen() {
  const router = useRouter();
  const { household, people, ready, offline, refresh, leaveHousehold } = useHousehold();
  const [leaving, setLeaving] = useState(false);
  const save = useSave();
  const full = !!household && people.length >= household.max_members;

  return (
    <Screen scroll contentStyle={styles.page}>
      <View style={styles.header}>
        <AppText variant="overline" color={colors.primary}>YOUR PEOPLE</AppText>
        <AppText variant="title">{household?.name ?? 'Crew'}</AppText>
      </View>

      {offline ? (
        <Card style={styles.block}>
          <AppText>Can&apos;t reach Mesā, so this may be out of date.</AppText>
          <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
        </Card>
      ) : null}

      {ready && !household ? <Setup /> : null}

      {household ? (
        <>
          {!full ? (
            <Card style={styles.block}>
              <AppText variant="heading">Invite your person</AppText>
              <AppText color={colors.textMuted}>They make an account, open Crew, and type this code.</AppText>
              <AppText selectable style={styles.code}>{household.code.slice(0, 4)} {household.code.slice(4)}</AppText>
            </Card>
          ) : null}
          <AppText variant="heading">Today</AppText>
          {people.map((p) => <DayCard key={p.id} person={p} day={dayKey()} detail />)}
          <Button label="Log food" onPress={() => router.push('/log')} />
          {leaving ? (
            <Card style={styles.block}>
              <AppText>
                {people.length > 1
                  ? "You'll lose access to the shared pantry and recipes. Your own food log stays with you."
                  : "You're the only one here, so this deletes the pantry and recipes for good."}
              </AppText>
              {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
              <Button label="Leave household" loading={save.saving} onPress={() => void save.run(leaveHousehold).then(() => setLeaving(false))} />
              <Button label="Stay" variant="ghost" onPress={() => setLeaving(false)} />
            </Card>
          ) : (
            <Button label="Leave household" variant="ghost" onPress={() => setLeaving(true)} />
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Setup() {
  const { createHousehold, joinHousehold } = useHousehold();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const start = useSave();
  const join = useSave();
  return (
    <>
      <Card style={styles.block}>
        <AppText variant="heading">Join with a code</AppText>
        <AppText color={colors.textMuted}>If your person already started one, their Crew tab shows the code.</AppText>
        <TextField value={code} onChangeText={(t) => setCode(t.toUpperCase())} placeholder="ABCD 2345" autoCapitalize="characters" autoCorrect={false} maxLength={10} accessibilityLabel="Household code" />
        {join.error ? <AppText color={colors.danger}>{join.error}</AppText> : null}
        <Button label="Join household" disabled={code.replace(/[^A-Z0-9]/g, '').length < 8} loading={join.saving} onPress={() => void join.run(() => joinHousehold(code))} />
      </Card>
      <Card style={styles.block}>
        <AppText variant="heading">Or start one</AppText>
        <TextField value={name} onChangeText={setName} placeholder="Our kitchen" maxLength={60} accessibilityLabel="Household name" />
        {start.error ? <AppText color={colors.danger}>{start.error}</AppText> : null}
        <Button label="Start household" variant="secondary" disabled={!name.trim()} loading={start.saving} onPress={() => void start.run(() => createHousehold(name))} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.base, paddingBottom: 130 },
  header: { marginTop: spacing.lg, gap: spacing.xs },
  block: { gap: spacing.md },
  code: { fontFamily: fonts.serifBold, fontSize: 34, lineHeight: 44, letterSpacing: 4, color: colors.primary, textAlign: 'center' },
});
