import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Button, Card, MacroBar, Screen, ScreenHeader } from '@/components';
import { AmountField } from '@/features/household/AmountField';
import { FoodPicker } from '@/features/household/FoodPicker';
import { useHousehold, type PantryItem, type Recipe } from '@/features/household/HouseholdProvider';
import { NeedHousehold } from '@/features/household/NeedHousehold';
import {
  formatAmount, parseAmount, perServing, restore, swap, type Ingredient,
} from '@/features/household/nutrition';
import { useSave } from '@/features/household/useSave';
import { colors, radius, spacing } from '@/theme';

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipes } = useHousehold();
  const recipe = recipes.find((r) => r.id === id);
  return (
    <Screen scroll>
      <ScreenHeader title={recipe?.title ?? 'Recipe'} fallback="/recipes" />
      <NeedHousehold>
        {recipe ? <Body recipe={recipe} /> : <AppText color={colors.textMuted}>This recipe was removed.</AppText>}
      </NeedHousehold>
    </Screen>
  );
}

function inPantry(pantry: PantryItem[], i: Ingredient): PantryItem | undefined {
  const name = i.name.toLowerCase();
  return pantry.find(
    (p) => (p.food && i.food && p.food.id === i.food.id) || p.name.toLowerCase() === name,
  );
}

function Body({ recipe }: { recipe: Recipe }) {
  const router = useRouter();
  const { pantry, saveRecipe, removeRecipe } = useHousehold();
  const [cookFor, setCookFor] = useState(recipe.servings);
  const [open, setOpen] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<Ingredient | null>(null);
  const [confirm, setConfirm] = useState(false);
  const save = useSave();

  const { macros, missing } = perServing(recipe.ingredients, recipe.servings);
  const factor = cookFor / recipe.servings;
  const changed = recipe.ingredients.some((i) => i.was || i.off);
  const link = recipe.source_url && /^https?:\/\//.test(recipe.source_url) ? recipe.source_url : null;

  const change = (next: Ingredient) =>
    save.run(() =>
      saveRecipe({ ingredients: recipe.ingredients.map((i) => (i.id === next.id ? next : i)) }, recipe.id),
    );

  return (
    <View style={styles.wrap}>
      <View style={styles.meta}>
        <AppText color={colors.textMuted}>
          {[recipe.minutes && `${recipe.minutes} minutes`, recipe.source_name].filter(Boolean).join(' · ')}
        </AppText>
        {link ? (
          <Pressable onPress={() => void Linking.openURL(link)} accessibilityRole="link" style={styles.link}>
            <AppText variant="label" color={colors.primary}>Open the original recipe</AppText>
          </Pressable>
        ) : null}
      </View>

      <Card style={styles.block}>
        <AppText variant="label">Per serving</AppText>
        <MacroBar
          calories={Math.round(macros.kcal)}
          protein={Math.round(macros.protein)}
          carbs={Math.round(macros.carbs)}
          fat={Math.round(macros.fat)}
        />
        {missing.length ? (
          <AppText variant="caption" color={colors.danger}>
            These numbers leave out {missing.join(', ')}. Match each one to a food to count it.
          </AppText>
        ) : null}
        <Button
          label="Log what I ate"
          onPress={() => router.push({ pathname: '/log', params: { recipe: recipe.id } })}
        />
      </Card>

      <View style={styles.scale}>
        <AppText variant="heading" style={styles.flex}>Ingredients</AppText>
        <Step icon="remove" label="Fewer servings" onPress={() => setCookFor((n) => Math.max(1, n - 1))} />
        <AppText variant="label">{formatAmount(cookFor)} {cookFor === 1 ? 'serving' : 'servings'}</AppText>
        <Step icon="add" label="More servings" onPress={() => setCookFor((n) => n + 1)} />
      </View>
      {changed ? (
        <AppText variant="caption" color={colors.textMuted}>
          You&apos;ve changed this from the original. A swapped food can need a different cooking time.
        </AppText>
      ) : null}
      {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}

      <Card padded={false}>
        {recipe.ingredients.map((i) => {
          const have = inPantry(pantry, i);
          return (
            <View key={i.id} style={styles.ing}>
              <Pressable onPress={() => setOpen(open === i.id ? null : i.id)} style={styles.ingRow} accessibilityRole="button" accessibilityLabel={`Change ${i.name}`}>
                <View style={styles.flex}>
                  <AppText variant="bodyLarge" color={i.off ? colors.textMuted : colors.text} style={i.off && styles.off}>
                    {i.amount === null ? '' : `${formatAmount(i.amount * factor)} ${i.unit} `}
                    {i.name}
                  </AppText>
                  {i.was ? (
                    <AppText variant="caption" color={colors.primary}>
                      Changed. The original was{' '}
                      {i.was.amount === null ? '' : `${formatAmount(i.was.amount * factor)} ${i.was.unit} `}
                      {i.was.name}
                    </AppText>
                  ) : null}
                  {i.off ? <AppText variant="caption" color={colors.primary}>Left out</AppText> : null}
                  {!i.off && have && have.status !== 'have' ? (
                    <AppText variant="caption" color={colors.danger}>{have.status === 'low' ? 'Running low at home' : 'You are out of this'}</AppText>
                  ) : null}
                </View>
                {!i.off && have?.status === 'have' ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} accessibilityLabel="In the pantry" />
                ) : null}
                <Ionicons name={open === i.id ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
              </Pressable>
              {open === i.id ? (
                <Tools
                  key={`${i.name}${i.amount}${i.unit}`}
                  item={i}
                  saving={save.saving}
                  onSwap={() => setSwapping(i)}
                  onChange={(next) => void change(next)}
                />
              ) : null}
            </View>
          );
        })}
      </Card>

      <AppText variant="heading">Steps</AppText>
      {recipe.steps.map((s, n) => (
        <View key={n} style={styles.step}>
          <AppText variant="heading" color={colors.primary}>{n + 1}</AppText>
          <AppText variant="bodyLarge" style={styles.flex}>{s}</AppText>
        </View>
      ))}
      {!recipe.steps.length ? <AppText color={colors.textMuted}>No steps written yet.</AppText> : null}

      <Button label="Edit recipe" variant="secondary" onPress={() => router.push({ pathname: '/recipes/edit', params: { id: recipe.id } })} />
      {confirm ? (
        <Card style={styles.block}>
          <AppText>Delete this for both of you? It can&apos;t be brought back.</AppText>
          <Button
            label="Delete recipe"
            loading={save.saving}
            onPress={() => void save.run(() => removeRecipe(recipe.id)).then((ok) => ok && router.replace('/recipes'))}
          />
          <Button label="Keep it" variant="ghost" onPress={() => setConfirm(false)} />
        </Card>
      ) : (
        <Button label="Delete recipe" variant="ghost" onPress={() => setConfirm(true)} />
      )}

      <FoodPicker
        visible={!!swapping}
        title={swapping?.food ? `Swap ${swapping.name}` : 'Match to a food'}
        initialQuery={swapping && !swapping.food ? swapping.name : ''}
        onClose={() => setSwapping(null)}
        onPick={(food) => {
          if (swapping) void change(swapping.food ? swap(swapping, food) : { ...swapping, food });
          setSwapping(null);
        }}
      />
    </View>
  );
}

function Tools({ item, saving, onSwap, onChange }: { item: Ingredient; saving: boolean; onSwap: () => void; onChange: (i: Ingredient) => void }) {
  const [amount, setAmount] = useState(item.amount === null ? '' : String(Math.round(item.amount * 100) / 100));
  const [unit, setUnit] = useState(item.unit);
  const n = parseAmount(amount);
  const dirty = n !== null && (Math.abs(n - (item.amount ?? -1)) > 0.005 || unit !== item.unit);

  if (item.off) {
    return <View style={styles.tools}><Button label="Put it back" variant="secondary" loading={saving} onPress={() => onChange({ ...item, off: false })} /></View>;
  }
  return (
    <View style={styles.tools}>
      <AmountField food={item.food} amount={amount} unit={unit} onAmount={setAmount} onUnit={setUnit} />
      <AppText variant="caption" color={colors.textMuted}>This is the amount for the whole recipe as written.</AppText>
      {dirty ? (
        <Button
          label="Save amount"
          loading={saving}
          onPress={() =>
            onChange({
              ...item, amount: n, unit,
              was: item.was ?? { name: item.name, amount: item.amount, unit: item.unit, food: item.food },
            })
          }
        />
      ) : null}
      <Button label={item.food ? 'Swap for another food' : 'Match to a food'} variant="secondary" onPress={onSwap} />
      {item.was ? <Button label="Go back to the original" variant="secondary" onPress={() => onChange(restore(item))} /> : null}
      <Button label="Leave it out" variant="ghost" onPress={() => onChange({ ...item, off: true })} />
    </View>
  );
}

function Step({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.stepper} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.base },
  meta: { gap: spacing.xs },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  block: { gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  scale: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  stepper: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  ing: { borderBottomWidth: 1, borderBottomColor: colors.border },
  ingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.base, paddingVertical: spacing.md, minHeight: 52 },
  off: { textDecorationLine: 'line-through' },
  tools: { gap: spacing.sm, padding: spacing.base, paddingTop: 0 },
  step: { flexDirection: 'row', gap: spacing.base },
});
