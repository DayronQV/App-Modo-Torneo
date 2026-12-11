import { StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, OfflineNotice, Screen, TeamBadge } from '@/components';
import { placeholderLastUpdate, placeholderStandings, placeholderTournament } from '@/data/placeholder';
import { colors, fonts } from '@/theme';

// Placeholder: real connectivity state comes with the offline work (issue #11).
const SHOW_OFFLINE_NOTICE = true;

export default function Tabla() {
  return (
    <Screen>
      <AppHeader showBack backHref="/torneos" />
      <View>
        <AppText variant="label">{placeholderTournament.name}</AppText>
        <AppText variant="title" accessibilityRole="header">
          Tabla de posiciones
        </AppText>
      </View>

      {SHOW_OFFLINE_NOTICE ? <OfflineNotice lastUpdate={placeholderLastUpdate} /> : null}

      <Card style={styles.table}>
        <View style={[styles.row, styles.head]}>
          <AppText variant="label" style={styles.pos}> </AppText>
          <AppText variant="label" style={styles.team}>Equipo</AppText>
          <AppText variant="label" style={styles.num}>PJ</AppText>
          <AppText variant="label" style={styles.num}>Pts</AppText>
        </View>
        {placeholderStandings.map((row, i) => (
          <View key={row.team.id} style={[styles.row, i > 0 && styles.divider]}>
            <AppText style={styles.pos}>{i + 1}</AppText>
            <View style={[styles.team, styles.teamCell]}>
              <TeamBadge team={row.team} size={34} />
              <AppText style={styles.teamName}>{row.team.name}</AppText>
            </View>
            <AppText style={styles.num}>{row.played}</AppText>
            <AppText style={[styles.num, styles.points]}>{row.points}</AppText>
          </View>
        ))}
      </Card>

      <AppText variant="muted" style={styles.italic}>
        Última actualización: {placeholderLastUpdate}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  table: { padding: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12 },
  head: { backgroundColor: colors.surfaceRaised },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pos: { width: 28, fontSize: 18 },
  team: { flex: 1 },
  teamCell: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teamName: { fontSize: 18, fontWeight: '600' },
  num: { width: 48, textAlign: 'center', fontSize: 18, color: colors.text },
  points: { fontFamily: fonts.displayHeavy, fontSize: 22 },
  italic: { fontStyle: 'italic' },
});
