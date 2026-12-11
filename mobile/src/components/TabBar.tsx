import { Ionicons } from '@expo/vector-icons';
import { useGlobalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { loadDefaultTournamentId, useLocalRead } from '@/features/torneos';
import { colors, minTouchSize, spacing } from '@/theme';
import { AppText } from './AppText';

type IconName = ComponentProps<typeof Ionicons>['name'];
type TabKey = 'torneos' | 'calendario' | 'tabla' | 'cuenta';

const tabs: { key: TabKey; label: string; icon: IconName }[] = [
  { key: 'torneos', label: 'Torneos', icon: 'trophy-outline' },
  { key: 'calendario', label: 'Calendario', icon: 'calendar-outline' },
  { key: 'tabla', label: 'Tabla', icon: 'stats-chart-outline' },
  { key: 'cuenta', label: 'Cuenta', icon: 'person-outline' },
];

function activeTab(pathname: string): TabKey {
  if (pathname.startsWith('/cuenta')) return 'cuenta';
  if (pathname.endsWith('/tabla')) return 'tabla';
  // The match detail and result screens belong to the calendar flow.
  if (pathname.includes('/calendario') || pathname.includes('/partidos/')) return 'calendario';
  return 'torneos';
}

/** Bottom navigation. Calendario and Tabla keep the current tournament id. */
export function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const { torneoId } = useGlobalSearchParams<{ torneoId?: string }>();
  const insets = useSafeAreaInsets();
  // Without a tournament in the route, use the account's most recent one from SQLite.
  const { state } = useLocalRead(loadDefaultTournamentId, [pathname]);
  const fallbackId = state.kind === 'ok' ? state.value : null;
  const id = torneoId ?? fallbackId;
  const current = activeTab(pathname);

  // With no tournament at all, the tabs lead to the list, which explains the empty state.
  const hrefs: Record<TabKey, Href> = {
    torneos: '/torneos',
    calendario: id ? { pathname: '/torneos/[torneoId]/calendario', params: { torneoId: id } } : '/torneos',
    tabla: id ? { pathname: '/torneos/[torneoId]/tabla', params: { torneoId: id } } : '/torneos',
    cuenta: '/cuenta',
  };

  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.xs }]}>
      {tabs.map((tab) => {
        const selected = tab.key === current;
        const color = selected ? colors.accent : colors.text;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab.label}
            onPress={() => router.navigate(hrefs[tab.key])}
            style={styles.tab}>
            <Ionicons name={tab.icon} size={26} color={color} />
            <AppText style={[styles.label, { color }]}>{tab.label}</AppText>
            <View style={[styles.indicator, selected && styles.indicatorOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  tab: { flex: 1, alignItems: 'center', minHeight: minTouchSize + 8, paddingTop: spacing.sm, gap: 2 },
  label: { fontSize: 13 },
  indicator: { height: 3, width: 56, marginTop: 2, borderRadius: 2, backgroundColor: 'transparent' },
  indicatorOn: { backgroundColor: colors.accent },
});
