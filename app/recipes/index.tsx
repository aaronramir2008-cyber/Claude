import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppText, Button, Card, MacroBar, Screen, ScreenHeader } from '@/components';
import { useHousehold } from '@/features/household/HouseholdProvider';
import { NeedHousehold } from '@/features/household/NeedHousehold';
import { perServing } from '@/features/household/nutrition';
import { colors, spacing } from '@/theme';

export default function RecipesScreen() {
  const router = useRouter();
  const { recipes, people } = useHousehold();
  return (
    <Screen scroll>
      <ScreenHeader title="Recipes" subtitle="Yours and theirs, in one place." />
      <NeedHousehold>
        <View style={styles.list}>
          <Button label="Add a recipe" onPress={() => router.push('/recipes/edit')} />
          {recipes.map((r) => {
            const { macros, missing } = perServing(r.ingredients, r.servings);
            const by = people.find((p) => p.id === r.created_by)?.name;
            return (
              <Card key={r.id} style={styles.card} onPress={() => router.push({ pathname: '/recipes/[id]', params: { id: r.id } })}>
                <AppText variant="heading">{r.title}</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {[by && `By ${by}`, r.minutes && `${r.minutes} min`, r.source_name].filter(Boolean).join(' · ')}
                </AppText>
                <MacroBar
                  calories={Math.round(macros.kcal)}
                  protein={Math.round(macros.protein)}
                  carbs={Math.round(macros.carbs)}
                  fat={Math.round(macros.fat)}
                />
                {missing.length ? (
                  <AppText variant="caption" color={colors.danger}>Not counting {missing.join(', ')}</AppText>
                ) : null}
              </Card>
            );
          })}
          {!recipes.length ? (
            <AppText color={colors.textMuted} center>No recipes yet. Add one you already cook.</AppText>
          ) : null}
        </View>
      </NeedHousehold>
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md }, card: { gap: spacing.sm } });
