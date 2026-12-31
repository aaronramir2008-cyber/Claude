import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button } from '@/components';
import { useRouter } from 'expo-router';
import { PostCard } from '@/components/PostCard';
import { useAuth } from '@/features/auth/AuthProvider';
import { fetchFeed } from '@/features/feed/api';
import { DayCard } from '@/features/household/DayCard';
import { dayKey, useHousehold } from '@/features/household/HouseholdProvider';
import { colors, spacing } from '@/theme';
import type { FeedPost } from '@/types';

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { profile } = useAuth();
  const { people, household, ready, refresh } = useHousehold();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const data = await fetchFeed();
    setPosts(data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([load(), refresh()]);
    setRefreshing(false);
  }, [load, refresh]);

  const firstName = profile?.displayName?.split(' ')[0] ?? 'friend';

  return (
    <View style={styles.fill}>
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <PostCard post={item} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.list,
          { paddingTop: insets.top + spacing.base, paddingBottom: 120 },
        ]}
        ItemSeparatorComponent={() => <View style={{ height: spacing.lg }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <View>
              <AppText variant="overline" color={colors.primary}>
                THE TABLE
              </AppText>
              <AppText variant="title">Hey {firstName} 👋</AppText>
              <AppText variant="body" color={colors.textMuted}>
                What your table is eating today.
              </AppText>
            </View>
            {ready && !household ? (
              <Button label="Set up your household" onPress={() => router.push('/(tabs)/friends')} />
            ) : null}
            {household
              ? people.map((p) => (
                  <DayCard key={p.id} person={p} day={dayKey()} onPress={() => router.push('/(tabs)/friends')} />
                ))
              : null}
            {ready ? <Button label="Log food" variant="secondary" onPress={() => router.push('/log')} /> : null}
            <AppText variant="caption" color={colors.textMuted}>
              The posts below are samples until the feed is built.
            </AppText>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.lg },
  header: { marginBottom: spacing.lg, gap: spacing.base },
});
