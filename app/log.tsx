import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AppText, Button, Card, Chip, MacroBar, Screen, ScreenHeader, TextField } from '@/components';
import { AmountField } from '@/features/household/AmountField';
import { FoodPicker } from '@/features/household/FoodPicker';
import { dayKey, useHousehold, type LogDraft } from '@/features/household/HouseholdProvider';
import {
  formatAmount, macrosOf, parseAmount, perServing, scale, shortName, type Food, type Macros,
} from '@/features/household/nutrition';
import { useSave } from '@/features/household/useSave';
import { colors, spacing } from '@/theme';

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const KINDS = { recipe: 'A recipe', food: 'A food', numbers: 'Just numbers' } as const;

function mealNow(): LogDraft['meal'] {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 22 ? 'dinner' : 'snack';
}

export default function LogScreen() {
  const params = useLocalSearchParams<{ recipe?: string; day?: string }>();
  const router = useRouter();
  const { recipes, addLog } = useHousehold();
  const day = params.day ?? dayKey();

  const [kind, setKind] = useState<keyof typeof KINDS>(params.recipe || recipes.length ? 'recipe' : 'food');
  const [meal, setMeal] = useState(mealNow);
  const [recipeId, setRecipeId] = useState(params.recipe ?? null);
  const [servings, setServings] = useState('1');
  const [food, setFood] = useState<Food | null>(null);
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState('g');
  const [n, setN] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
  const [picking, setPicking] = useState(false);
  const save = useSave();

  const recipe = recipes.find((r) => r.id === recipeId);
  const per = recipe ? perServing(recipe.ingredients, recipe.servings) : null;

  let macros: Macros | null = null;
  let entry = { name: '', detail: '' };
  if (kind === 'recipe' && recipe && per) {
    const s = parseAmount(servings);
    if (s) macros = scale(per.macros, s);
    entry = { name: recipe.title, detail: `${formatAmount(s)} ${s === 1 ? 'serving' : 'servings'}` };
  } else if (kind === 'food' && food) {
    macros = macrosOf(food, parseAmount(amount), unit);
    entry = { name: shortName(food.name), detail: `${amount.trim()} ${unit}` };
  } else if (kind === 'numbers') {
    const [kcal, p, c, f] = [n.kcal, n.protein || '0', n.carbs || '0', n.fat || '0'].map(parseAmount);
    if (n.name.trim() && kcal !== null && p !== null && c !== null && f !== null) macros = { kcal, protein: p, carbs: c, fat: f };
    entry = { name: n.name.trim(), detail: '' };
  }

  const submit = async () => {
    if (!macros) return;
    const m = macros;
    const done = await save.run(() =>
      addLog({
        ...entry, eaten_on: day, meal,
        kcal: Math.round(m.kcal * 100) / 100, protein: Math.round(m.protein * 100) / 100,
        carbs: Math.round(m.carbs * 100) / 100, fat: Math.round(m.fat * 100) / 100,
        recipe_id: kind === 'recipe' ? recipeId : null,
      }),
    );
    if (done) router.replace('/(tabs)/profile');
  };

  return (
    <Screen scroll>
      <ScreenHeader title="Log food" subtitle={day === dayKey() ? 'Today' : day} fallback="/(tabs)/profile" />
      <View style={styles.form}>
        <View style={styles.chips}>
          {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => (
            <Chip key={k} label={KINDS[k]} selected={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>

        {kind === 'recipe' ? (
          <>
            {recipes.map((r) => (
              <Card key={r.id} onPress={() => setRecipeId(r.id)} style={r.id === recipeId ? styles.picked : styles.option}>
                <AppText variant="bodyLarge">{r.title}</AppText>
              </Card>
            ))}
            {!recipes.length ? <AppText color={colors.textMuted}>No recipes yet. Pick a food instead.</AppText> : null}
            {recipe ? (
              <TextField label="Servings you ate" value={servings} onChangeText={setServings} keyboardType="numbers-and-punctuation" hint={`The recipe makes ${formatAmount(recipe.servings)}.`} />
            ) : null}
            {per?.missing.length ? (
              <AppText variant="caption" color={colors.danger}>Not counting {per.missing.join(', ')}.</AppText>
            ) : null}
          </>
        ) : null}

        {kind === 'food' ? (
          <>
            <Button label={food ? 'Pick a different food' : 'Find a food'} variant="secondary" onPress={() => setPicking(true)} />
            {food ? (
              <>
                <AppText variant="bodyLarge">{food.name}</AppText>
                <AmountField food={food} amount={amount} unit={unit} onAmount={setAmount} onUnit={setUnit} />
              </>
            ) : null}
          </>
        ) : null}

        {kind === 'numbers' ? (
          <>
            <TextField label="What was it?" value={n.name} onChangeText={(name) => setN({ ...n, name })} />
            <TextField label="Calories" value={n.kcal} onChangeText={(kcal) => setN({ ...n, kcal })} keyboardType="decimal-pad" />
            <View style={styles.trio}>
              <View style={styles.flex}><TextField label="Protein g" value={n.protein} onChangeText={(protein) => setN({ ...n, protein })} keyboardType="decimal-pad" /></View>
              <View style={styles.flex}><TextField label="Carbs g" value={n.carbs} onChangeText={(carbs) => setN({ ...n, carbs })} keyboardType="decimal-pad" /></View>
              <View style={styles.flex}><TextField label="Fat g" value={n.fat} onChangeText={(fat) => setN({ ...n, fat })} keyboardType="decimal-pad" /></View>
            </View>
          </>
        ) : null}

        <View style={styles.chips}>
          {MEALS.map((m) => (
            <Chip key={m} label={m[0].toUpperCase() + m.slice(1)} selected={meal === m} onPress={() => setMeal(m)} />
          ))}
        </View>

        {macros ? (
          <MacroBar calories={Math.round(macros.kcal)} protein={Math.round(macros.protein)} carbs={Math.round(macros.carbs)} fat={Math.round(macros.fat)} />
        ) : null}
        {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
        <Button label="Add to my day" disabled={!macros} loading={save.saving} onPress={() => void submit()} />
      </View>

      <FoodPicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(f) => {
          setFood(f);
          const own = f.portions.find(([l]) => l !== 'oz')?.[0];
          setUnit(own === 'tablespoon' ? 'tbsp' : (own ?? 'g'));
          setAmount(own ? '1' : '100');
          setPicking(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.base },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  trio: { flexDirection: 'row', gap: spacing.sm },
  option: { padding: spacing.base },
  picked: { padding: spacing.base, borderColor: colors.primary, borderWidth: 2 },
});
