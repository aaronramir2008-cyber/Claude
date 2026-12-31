import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppText, Button, Screen, ScreenHeader, TextField } from '@/components';
import { useHousehold } from '@/features/household/HouseholdProvider';
import { parseAmount } from '@/features/household/nutrition';
import { useSave } from '@/features/household/useSave';
import { colors, spacing } from '@/theme';

export default function TargetsScreen() {
  const { ready } = useHousehold();
  return (
    <Screen scroll>
      <ScreenHeader title="Daily targets" subtitle="Only you can change yours." fallback="/(tabs)/profile" />
      {ready ? <Form /> : null}
    </Screen>
  );
}

function Form() {
  const router = useRouter();
  const { targets, me, saveTargets } = useHousehold();
  const now = targets.find((t) => t.user_id === me);
  const text = (n?: number | null) => (n == null ? '' : String(n));
  const [v, setV] = useState({ kcal: text(now?.kcal), protein: text(now?.protein), carbs: text(now?.carbs), fat: text(now?.fat) });
  const save = useSave();

  const submit = async () => {
    const [kcal, protein, carbs, fat] = [v.kcal, v.protein, v.carbs, v.fat].map((t) => {
      const n = parseAmount(t);
      return n === null ? null : Math.round(n);
    });
    if (kcal === null || kcal < 1000 || kcal > 8000) return save.setError('Set calories between 1,000 and 8,000.');
    if (protein === null || protein > 600) return save.setError('Set a protein target in grams.');
    if ((v.carbs.trim() && carbs === null) || (v.fat.trim() && fat === null)) return save.setError('Write carbs and fat as numbers, or leave them empty.');
    if (await save.run(() => saveTargets({ kcal, protein, carbs, fat }))) router.replace('/(tabs)/profile');
  };

  return (
    <View style={{ gap: spacing.base }}>
      <TextField label="Calories" value={v.kcal} onChangeText={(kcal) => setV({ ...v, kcal })} keyboardType="number-pad" />
      <TextField label="Protein g" value={v.protein} onChangeText={(protein) => setV({ ...v, protein })} keyboardType="number-pad" />
      <TextField label="Carbs g (optional)" value={v.carbs} onChangeText={(carbs) => setV({ ...v, carbs })} keyboardType="number-pad" />
      <TextField label="Fat g (optional)" value={v.fat} onChangeText={(fat) => setV({ ...v, fat })} keyboardType="number-pad" />
      {save.error ? <AppText color={colors.danger}>{save.error}</AppText> : null}
      <Button label="Save targets" onPress={() => void submit()} loading={save.saving} />
    </View>
  );
}
