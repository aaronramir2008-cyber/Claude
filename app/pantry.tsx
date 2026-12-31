import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Button, Card, Chip, Screen, ScreenHeader, TextField } from '@/components';
import { AmountField } from '@/features/household/AmountField';
import { FoodPicker } from '@/features/household/FoodPicker';
import { useHousehold, type PantryDraft, type PantryItem } from '@/features/household/HouseholdProvider';
import { NeedHousehold } from '@/features/household/NeedHousehold';
import { formatAmount, parseAmount, shortName, type Food } from '@/features/household/nutrition';
import { useSave } from '@/features/household/useSave';
import { colors, spacing } from '@/theme';

const STATUS = { have: 'Have it', low: 'Running low', out: 'Out' } as const;
const ORDER = { have: 0, low: 0, out: 1 };

export default function PantryScreen() {
  const { pantry, people, me, savePantry } = useHousehold();
  const [editing, setEditing] = useState<PantryItem | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const save = useSave();

  const shown = pantry
    .filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
  const other = people.find((p) => p.id !== me);

  return (
    <Screen scroll>
      <ScreenHeader title="Pantry" subtitle={other ? `Shared with ${other.name}` : 'Shared with your household'} />
      <NeedHousehold>
        {editing ? (
          <Editor key={editing === 'new' ? 'new' : editing.id} item={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        ) : (
          <View style={styles.list}>
            <Button label="Add a food" onPress={() => setEditing('new')} />
            {pantry.length > 6 ? (
              <TextField value={query} onChangeText={setQuery} placeholder="Search the pantry" accessibilityLabel="Search the pantry" />
            ) : null}
            {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
            {shown.map((p) => (
              <Card key={p.id} style={styles.item}>
                <Pressable style={styles.flex} onPress={() => setEditing(p)} accessibilityRole="button" accessibilityLabel={`Edit ${p.name}`}>
                  <AppText variant="bodyLarge" color={p.status === 'out' ? colors.textMuted : colors.text}>{p.name}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    {[p.amount === null ? '' : `${formatAmount(p.amount)} ${p.unit}`.trim(), people.find((x) => x.id === p.updated_by && x.id !== me)?.name]
                      .filter(Boolean)
                      .join(', updated by ') || 'No amount'}
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const next = { have: 'low', low: 'out', out: 'have' } as const;
                    void save.run(() => savePantry({ status: next[p.status] }, p.id));
                  }}
                  style={[styles.status, p.status === 'low' && styles.low, p.status === 'out' && styles.out]}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.name}: ${STATUS[p.status]}. Tap to change.`}
                >
                  <AppText variant="label" color={p.status === 'out' ? colors.textInverse : colors.text}>{STATUS[p.status]}</AppText>
                </Pressable>
              </Card>
            ))}
            {!shown.length ? (
              <AppText color={colors.textMuted} center>
                {pantry.length ? 'Nothing matches.' : 'Empty so far. Add what you have at home.'}
              </AppText>
            ) : null}
          </View>
        )}
      </NeedHousehold>
    </Screen>
  );
}

function Editor({ item, onDone }: { item: PantryItem | null; onDone: () => void }) {
  const { savePantry, removePantry } = useHousehold();
  const [name, setName] = useState(item?.name ?? '');
  const [food, setFood] = useState<Food | null>(item?.food ?? null);
  const [amount, setAmount] = useState(item ? formatPlain(item.amount) : '');
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [status, setStatus] = useState<PantryDraft['status']>(item?.status ?? 'have');
  const [picking, setPicking] = useState(false);
  const save = useSave();

  const submit = async () => {
    const n = amount.trim() ? parseAmount(amount) : null;
    if (!name.trim()) return save.setError('Give it a name.');
    if (amount.trim() && n === null) return save.setError('Write the amount as a number, like 2 or 1 1/2.');
    if (await save.run(() => savePantry({ name: name.trim(), amount: n, unit: n === null ? '' : unit, status, food }, item?.id))) onDone();
  };

  return (
    <View style={styles.form}>
      <TextField label="Name" value={name} onChangeText={setName} placeholder="Chicken thighs" />
      <Pressable onPress={() => setPicking(true)} style={styles.match} accessibilityRole="button">
        <Ionicons name={food ? 'checkmark-circle' : 'search'} size={20} color={food ? colors.success : colors.primary} />
        <AppText style={styles.flex} color={food ? colors.text : colors.primary}>
          {food ? food.name : 'Match it to a food for macros (optional)'}
        </AppText>
      </Pressable>
      <AmountField food={food} amount={amount} unit={unit} onAmount={setAmount} onUnit={setUnit} />
      <View style={styles.chips}>
        {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((s) => (
          <Chip key={s} label={STATUS[s]} selected={status === s} onPress={() => setStatus(s)} />
        ))}
      </View>
      {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
      <Button label={item ? 'Save' : 'Add to pantry'} onPress={() => void submit()} loading={save.saving} />
      {item ? (
        <Button
          label="Remove from pantry"
          variant="secondary"
          onPress={() => void save.run(() => removePantry(item.id)).then((ok) => ok && onDone())}
        />
      ) : null}
      <Button label="Cancel" variant="ghost" onPress={onDone} />
      <FoodPicker
        visible={picking}
        initialQuery={name}
        onClose={() => setPicking(false)}
        onPick={(f) => {
          setFood(f);
          if (!name.trim()) setName(shortName(f.name));
          setPicking(false);
        }}
      />
    </View>
  );
}

const formatPlain = (n: number | null) => (n === null ? '' : String(Math.round(n * 100) / 100));

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  form: { gap: spacing.base },
  flex: { flex: 1, minWidth: 0 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.base },
  status: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.base, borderRadius: 22, backgroundColor: colors.surfaceSunken },
  low: { backgroundColor: '#F0D9A8' },
  out: { backgroundColor: colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  match: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
});
