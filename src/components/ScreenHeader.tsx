import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from './AppText';
import { colors, spacing } from '@/theme';

type Props = { title: string; subtitle?: string; fallback?: Href };

/** Back arrow plus title. Falls back to a tab when opened from a link. */
export function ScreenHeader({ title, subtitle, fallback = '/(tabs)/cook' }: Props) {
  const router = useRouter();
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={styles.back}
      >
        <Ionicons name="chevron-back" size={26} color={colors.text} />
      </Pressable>
      <View style={styles.text}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? <AppText color={colors.textMuted}>{subtitle}</AppText> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, marginBottom: spacing.lg },
  back: { width: 44, height: 44, marginLeft: -spacing.md, alignItems: 'center', justifyContent: 'center' },
  text: { gap: spacing.xs },
});
