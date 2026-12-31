import { StyleSheet, View } from 'react-native';

import { AppText, Avatar, Card } from '@/components';
import { colors, radius, spacing } from '@/theme';
import { useHousehold, type Person } from './HouseholdProvider';
import { sum } from './nutrition';

/** One person's calories and macros for a day, against their own targets. */
export function DayCard({ person, day, onPress, detail }: { person: Person; day: string; onPress?: () => void; detail?: boolean }) {
  const { logs, targets, me } = useHousehold();
  const mine = logs.filter((l) => l.user_id === person.id && l.eaten_on === day);
  const total = sum(mine);
  const goal = targets.find((t) => t.user_id === person.id);

  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={styles.top}>
        <Avatar name={person.name} size={40} />
        <AppText variant="heading" style={styles.flex} numberOfLines={1}>
          {person.id === me ? 'You' : person.name}
        </AppText>
        <AppText variant="bodyLarge">
          {Math.round(total.kcal).toLocaleString()}
          {goal ? ` / ${goal.kcal.toLocaleString()}` : ''} cal
        </AppText>
      </View>
      <Bar value={total.kcal} goal={goal?.kcal} color={colors.depth} />
      <View style={styles.macros}>
        <Macro label="Protein" value={total.protein} goal={goal?.protein} color={colors.protein} />
        <Macro label="Carbs" value={total.carbs} goal={goal?.carbs} color={colors.carbs} />
        <Macro label="Fat" value={total.fat} goal={goal?.fat} color={colors.fat} />
      </View>
      {detail
        ? mine.map((l) => (
            <View key={l.id} style={styles.line}>
              <AppText style={styles.flex}>{l.name}</AppText>
              <AppText color={colors.textMuted}>
                {Math.round(l.kcal)} cal, {Math.round(l.protein)}g protein
              </AppText>
            </View>
          ))
        : null}
      {!mine.length ? <AppText variant="caption" color={colors.textMuted}>Nothing logged yet.</AppText> : null}
    </Card>
  );
}

function Macro({ label, value, goal, color }: { label: string; value: number; goal?: number | null; color: string }) {
  return (
    <View style={styles.flex}>
      <AppText variant="label">
        {Math.round(value)}
        {goal ? ` / ${goal}` : ''}g
      </AppText>
      <AppText variant="caption" color={colors.textMuted}>{label}</AppText>
      <Bar value={value} goal={goal} color={color} />
    </View>
  );
}

function Bar({ value, goal, color }: { value: number; goal?: number | null; color: string }) {
  if (!goal) return null;
  return (
    <View style={styles.track}>
      <View style={[styles.bar, { width: `${Math.min(100, (value / goal) * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  macros: { flexDirection: 'row', gap: spacing.base },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceSunken, overflow: 'hidden', marginTop: spacing.xs },
  bar: { height: 6, borderRadius: radius.pill },
  line: { flexDirection: 'row', gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
});
