import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Button, Card, MacroBar, Screen, ScreenHeader, TextField } from '@/components';
import { AmountField } from '@/features/household/AmountField';
import { FoodPicker } from '@/features/household/FoodPicker';
import { useHousehold, type Recipe } from '@/features/household/HouseholdProvider';
import { NeedHousehold } from '@/features/household/NeedHousehold';
import { parseAmount, perServing, shortName, unitsFor, type Ingredient } from '@/features/household/nutrition';
import { useSave } from '@/features/household/useSave';
import { colors, spacing } from '@/theme';

/** Amounts stay as typed text while editing, so "1 1/2" isn't mangled. */
type Line = Ingredient & { text: string };

export default function EditRecipe() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { recipes } = useHousehold();
  const recipe = id ? recipes.find((r) => r.id === id) : undefined;
  return (
    <Screen scroll>
      <ScreenHeader title={id ? 'Edit recipe' : 'New recipe'} fallback="/recipes" />
      <NeedHousehold>
        {id && !recipe ? <AppText color={colors.textMuted}>This recipe was removed.</AppText> : <Form key={id ?? 'new'} recipe={recipe} />}
      </NeedHousehold>
    </Screen>
  );
}

const plain = (n: number | null) => (n === null ? '' : String(Math.round(n * 1000) / 1000));

function Form({ recipe }: { recipe?: Recipe }) {
  const router = useRouter();
  const { saveRecipe } = useHousehold();
  const [title, setTitle] = useState(recipe?.title ?? '');
  const [servings, setServings] = useState(plain(recipe?.servings ?? 2));
  const [minutes, setMinutes] = useState(plain(recipe?.minutes ?? null));
  const [sourceName, setSourceName] = useState(recipe?.source_name ?? '');
  const [sourceUrl, setSourceUrl] = useState(recipe?.source_url ?? '');
  const [steps, setSteps] = useState(recipe?.steps.join('\n') ?? '');
  const [lines, setLines] = useState<Line[]>(() => (recipe?.ingredients ?? []).map((i) => ({ ...i, text: plain(i.amount) })));
  const [picking, setPicking] = useState(false);
  const save = useSave();

  const patch = (id: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const built: Ingredient[] = lines.map(({ text, ...i }) => ({ ...i, name: i.name.trim(), amount: parseAmount(text) }));
  const count = parseAmount(servings);
  const { macros, missing } = perServing(built, count || 1);

  const submit = async () => {
    const mins = minutes.trim() ? parseAmount(minutes) : null;
    const url = sourceUrl.trim();
    if (!title.trim()) return save.setError('Give the recipe a name.');
    if (!count) return save.setError('How many servings does it make?');
    if (minutes.trim() && mins === null) return save.setError('Write the minutes as a number.');
    if (built.some((i) => !i.name)) return save.setError('One ingredient has no name.');
    const bad = lines.find((l) => l.text.trim() && parseAmount(l.text) === null);
    if (bad) return save.setError(`Write the amount of ${bad.name} as a number, like 2 or 1 1/2.`);
    if (url && !/^https?:\/\//.test(url)) return save.setError('The link should start with https://');
    let saved = '';
    const done = await save.run(async () => {
      saved = await saveRecipe(
        {
          title: title.trim(), servings: count, minutes: mins === null ? null : Math.round(mins),
          source_name: sourceName.trim() || null, source_url: url || null,
          ingredients: built,
          steps: steps.split('\n').map((s) => s.trim()).filter(Boolean),
        },
        recipe?.id,
      );
    });
    if (done) router.replace({ pathname: '/recipes/[id]', params: { id: saved } });
  };

  return (
    <View style={styles.form}>
      <TextField label="Name" value={title} onChangeText={setTitle} placeholder="Lime paprika chicken" />
      <View style={styles.pair}>
        <View style={styles.flex}><TextField label="Servings" value={servings} onChangeText={setServings} keyboardType="decimal-pad" /></View>
        <View style={styles.flex}><TextField label="Minutes" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" /></View>
      </View>

      <AppText variant="heading">Ingredients</AppText>
      {lines.map((l) => (
        <Card key={l.id} style={styles.line}>
          <View style={styles.pair}>
            <View style={styles.flex}>
              <TextField value={l.name} onChangeText={(name) => patch(l.id, { name })} accessibilityLabel="Ingredient name" />
            </View>
            <Pressable onPress={() => setLines((ls) => ls.filter((x) => x.id !== l.id))} style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove ${l.name}`}>
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
          </View>
          {l.food ? <AppText variant="caption" color={colors.textMuted}>{l.food.name}</AppText> : null}
          <AmountField food={l.food} amount={l.text} unit={l.unit} onAmount={(text) => patch(l.id, { text })} onUnit={(unit) => patch(l.id, { unit })} />
        </Card>
      ))}
      <Button label="Add an ingredient" variant="secondary" onPress={() => setPicking(true)} />

      {lines.length ? (
        <Card style={styles.line}>
          <AppText variant="label">Per serving</AppText>
          <MacroBar calories={Math.round(macros.kcal)} protein={Math.round(macros.protein)} carbs={Math.round(macros.carbs)} fat={Math.round(macros.fat)} />
          {missing.length ? <AppText variant="caption" color={colors.danger}>Still needs an amount: {missing.join(', ')}</AppText> : null}
        </Card>
      ) : null}

      <TextField label="Steps, one per line" value={steps} onChangeText={setSteps} multiline style={styles.steps} />
      <TextField label="Where it's from (optional)" value={sourceName} onChangeText={setSourceName} placeholder="My own, or the chef's name" />
      <TextField label="Link (optional)" value={sourceUrl} onChangeText={setSourceUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://" />

      {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
      <Button label="Save recipe" onPress={() => void submit()} loading={save.saving} />

      <FoodPicker
        visible={picking}
        title="Add an ingredient"
        onClose={() => setPicking(false)}
        onPick={(food) => {
          const own = Object.keys(unitsFor(food)).find((u) => !['g', 'kg', 'oz', 'lb'].includes(u));
          setLines((ls) => [
            ...ls,
            { id: `i${Date.now().toString(36)}${ls.length}`, name: shortName(food.name), food, amount: null, text: '', unit: own ?? 'g' },
          ]);
          setPicking(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.base },
  pair: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  line: { gap: spacing.md, padding: spacing.base },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  steps: { minHeight: 160, textAlignVertical: 'top' },
});
