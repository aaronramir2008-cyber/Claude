import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button, TextField } from '@/components';
import { colors, spacing } from '@/theme';
import { loadFoods, searchFoods } from './foods';
import { parseAmount, type Food } from './nutrition';

type Props = {
  visible: boolean;
  title?: string;
  initialQuery?: string;
  onClose: () => void;
  onPick: (food: Food) => void;
};

/** Search USDA foods, or type in the numbers from a package label. */
export function FoodPicker(props: Props) {
  return (
    <Modal visible={props.visible} animationType={Platform.OS === 'web' ? 'none' : 'slide'} onRequestClose={props.onClose}>
      {props.visible ? <Body {...props} /> : null}
    </Modal>
  );
}

function Body({ title = 'Find a food', initialQuery = '', onClose, onPick }: Props) {
  const insets = useSafeAreaInsets();
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [label, setLabel] = useState(false);

  useEffect(() => {
    loadFoods().then(setFoods, () => setFailed(true));
  }, []);
  const hits = useMemo(() => (foods ? searchFoods(foods, query) : []), [foods, query]);

  return (
    <View style={[styles.fill, { paddingTop: insets.top + spacing.base }]}>
      <View style={styles.head}>
        <AppText variant="heading" style={styles.flex}>{label ? 'From the label' : title}</AppText>
        <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
      </View>

      {label ? (
        <LabelForm name={query} onBack={() => setLabel(false)} onDone={onPick} />
      ) : (
        <>
          <View style={styles.search}>
            <TextField
              value={query}
              onChangeText={setQuery}
              placeholder="Chicken thigh raw"
              autoFocus
              autoCorrect={false}
              accessibilityLabel="Search foods"
            />
          </View>
          {failed ? (
            <AppText style={styles.note} color={colors.danger}>
              The food list didn&apos;t load. Check your connection and reopen this.
            </AppText>
          ) : !foods ? (
            <ActivityIndicator color={colors.primary} style={styles.note} />
          ) : (
            <FlatList
              data={hits}
              keyExtractor={(f) => f.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: insets.bottom + spacing['3xl'] }}
              renderItem={({ item }) => (
                <Pressable onPress={() => onPick(item)} style={styles.row} accessibilityRole="button">
                  <AppText variant="bodyLarge">{item.name}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    Per 100 g: {Math.round(item.kcal)} cal, {Math.round(item.protein)}g protein,{' '}
                    {Math.round(item.carbs)}g carbs, {Math.round(item.fat)}g fat
                  </AppText>
                </Pressable>
              )}
              ListEmptyComponent={
                <AppText style={styles.note} color={colors.textMuted}>
                  {query.trim() ? 'No match. Try fewer words, or use the label.' : 'Type a food. Say raw or cooked to get the right one.'}
                </AppText>
              }
              ListFooterComponent={
                <View style={styles.footer}>
                  <Button label="Enter it from a package label" variant="secondary" onPress={() => setLabel(true)} />
                </View>
              }
            />
          )}
        </>
      )}
    </View>
  );
}

function LabelForm({ name: start, onBack, onDone }: { name: string; onBack: () => void; onDone: (f: Food) => void }) {
  const [v, setV] = useState({ name: start, grams: '', kcal: '', protein: '', carbs: '', fat: '' });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (t: string) => setV((p) => ({ ...p, [k]: t }));

  const done = () => {
    const [grams, kcal, protein, carbs, fat] = [v.grams, v.kcal, v.protein, v.carbs, v.fat].map(parseAmount);
    if (!v.name.trim() || !grams || kcal === null || protein === null || carbs === null || fat === null) {
      setError('Fill in every box. Use 0 where the label says 0.');
      return;
    }
    const by = 100 / grams;
    onDone({
      id: `label-${Date.now().toString(36)}`,
      name: v.name.trim(),
      kcal: kcal * by, protein: protein * by, carbs: carbs * by, fat: fat * by,
      portions: [['serving', grams]],
    });
  };

  return (
    <View style={styles.form}>
      <TextField label="Name" value={v.name} onChangeText={set('name')} />
      <TextField label="One serving, in grams (or ml)" value={v.grams} onChangeText={set('grams')} keyboardType="decimal-pad" />
      <View style={styles.pair}>
        <View style={styles.flex}><TextField label="Calories" value={v.kcal} onChangeText={set('kcal')} keyboardType="decimal-pad" /></View>
        <View style={styles.flex}><TextField label="Protein g" value={v.protein} onChangeText={set('protein')} keyboardType="decimal-pad" /></View>
      </View>
      <View style={styles.pair}>
        <View style={styles.flex}><TextField label="Carbs g" value={v.carbs} onChangeText={set('carbs')} keyboardType="decimal-pad" /></View>
        <View style={styles.flex}><TextField label="Fat g" value={v.fat} onChangeText={set('fat')} keyboardType="decimal-pad" /></View>
      </View>
      {error ? <AppText variant="caption" color={colors.danger}>{error}</AppText> : null}
      <Button label="Use this food" onPress={done} />
      <Button label="Back to search" variant="ghost" onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: { padding: spacing.lg, paddingTop: spacing.sm },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 2 },
  note: { padding: spacing.lg },
  footer: { padding: spacing.lg },
  form: { padding: spacing.lg, gap: spacing.base },
  pair: { flexDirection: 'row', gap: spacing.md },
});
