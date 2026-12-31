import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip, TextField } from '@/components';
import { spacing } from '@/theme';
import { unitsFor, type Food } from './nutrition';

type Props = {
  food: Food | null;
  amount: string;
  unit: string;
  onAmount: (t: string) => void;
  onUnit: (u: string) => void;
};

/** An amount box plus only the units we can weigh for this food. */
export function AmountField({ food, amount, unit, onAmount, onUnit }: Props) {
  const units = useMemo(() => {
    const all = Object.keys(unitsFor(food)).filter((u) => u !== 'kg' && u !== 'ml');
    // The food's own portions (large, cup, slice) read best first.
    const plain = ['g', 'oz', 'lb'];
    const list = [...all.filter((u) => !plain.includes(u)), ...plain];
    return unit && !list.includes(unit) ? [unit, ...list] : list;
  }, [food, unit]);

  return (
    <View style={styles.wrap}>
      <TextField
        label="Amount"
        value={amount}
        onChangeText={onAmount}
        placeholder="1 1/2"
        keyboardType="numbers-and-punctuation"
        accessibilityLabel="Amount"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.units}>
        {units.map((u) => (
          <Chip key={u} label={u} selected={u === unit} onPress={() => onUnit(u)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  units: { gap: spacing.sm, paddingVertical: spacing.xs },
});
