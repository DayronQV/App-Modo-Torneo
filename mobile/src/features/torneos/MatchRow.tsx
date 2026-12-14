import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card, TeamBadge } from '@/components';
import { colors, minTouchSize } from '@/theme';
import type { MatchView } from './views';

/** Calendar row: home | score or kickoff | away. Memoized so changing round only renders the new rows. */
export const MatchRow = memo(function MatchRow({
  match: m,
  onOpen,
}: {
  match: MatchView;
  onOpen: (matchId: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${m.home.name} contra ${m.away.name}`}
      onPress={() => onOpen(m.id)}>
      <Card style={styles.match}>
        <View style={styles.side}>
          <TeamBadge team={m.home} size={36} />
          <AppText variant="section" numberOfLines={2} style={styles.name}>
            {m.home.name}
          </AppText>
        </View>
        <View style={styles.center}>
          <View style={styles.pill}>
            <AppText
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={m.scoreLabel ? styles.score : styles.time}>
              {m.scoreLabel ?? m.kickoff}
            </AppText>
          </View>
          <AppText variant="muted" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.status}>
            {m.statusLabel}
          </AppText>
        </View>
        <View style={styles.side}>
          <TeamBadge team={m.away} size={36} />
          <AppText variant="section" numberOfLines={2} style={styles.name}>
            {m.away.name}
          </AppText>
        </View>
      </Card>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  // 3-column grid: equal side columns around a fixed-width center column.
  match: { flexDirection: 'row', alignItems: 'center', minHeight: minTouchSize + 20, paddingHorizontal: 8, paddingVertical: 10 },
  side: { flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', gap: 4 },
  name: { fontSize: 15, lineHeight: 18, textAlign: 'center', alignSelf: 'stretch' },
  center: { width: 84, alignItems: 'center', gap: 4 },
  pill: { width: 72, alignItems: 'center', paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  score: { color: colors.accent, fontSize: 19, fontWeight: '700' },
  time: { color: colors.text, fontSize: 13 },
  status: { fontSize: 12, textAlign: 'center', alignSelf: 'stretch' },
});
