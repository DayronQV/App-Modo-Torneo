import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, Screen, TeamBadge, DataAttribution } from '@/components';
import { ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  EmptyState,
  feedbackFromSnapshotSync,
  loadStandings,
  NotDownloadedState,
  ReadBoundary,
  RefreshButton,
  SyncFeedbackBanner,
  useLocalRead,
  useTournamentSync,
  type SyncFeedback,
} from '@/features/torneos';
import { colors, fonts } from '@/theme';

const columns = [
  { key: 'played', label: 'PJ' },
  { key: 'won', label: 'PG' },
  { key: 'drawn', label: 'PE' },
  { key: 'lost', label: 'PP' },
  { key: 'goalsFor', label: 'GF' },
  { key: 'goalsAgainst', label: 'GC' },
  { key: 'goalDifference', label: 'DG' },
  { key: 'points', label: 'Pts' },
] as const;

export default function Tabla() {
  const { torneoId } = useLocalSearchParams<{ torneoId: string }>();
  const read = useLocalRead((repository) => loadStandings(repository, torneoId), [torneoId]);
  const { state: connectivity } = useConnectivity();
  const { isSyncingTournament, syncTournament } = useTournamentSync();
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);
  const syncing = isSyncingTournament(torneoId);
  const lastUpdate =
    read.state.kind === 'ok' && read.state.value.state === 'ready' ? read.state.value.lastUpdate : null;

  async function handleSync(hasCachedData: boolean) {
    if (!torneoId) return;
    setFeedback(null);
    const result = await syncTournament(torneoId, { validateSession: true });
    setFeedback(feedbackFromSnapshotSync(result, { hasCachedData, deviceOnline: connectivity.deviceOnline }));
  }

  return (
    <Screen>
      <AppHeader showBack backHref="/torneos" />
      <ConnectivityBanner
        lastUpdate={lastUpdate}
        retrying={syncing}
        onRetry={torneoId ? () => void handleSync(lastUpdate !== null) : undefined}
      />
      <SyncFeedbackBanner feedback={feedback} />

      <ReadBoundary read={read} reload={read.reload}>
        {(table) => {
          if (table.state === 'not-downloaded') {
            return (
              <NotDownloadedState
                downloading={syncing}
                error={feedback?.tone === 'error' ? feedback.message : null}
                onDownload={torneoId ? () => void handleSync(false) : undefined}
              />
            );
          }
          return (
            <>
              <View style={styles.headerRow}>
                <View style={styles.headerText}>
                  <AppText variant="label">{table.tournamentName}</AppText>
                  <AppText variant="title" accessibilityRole="header">
                    Tabla de posiciones
                  </AppText>
                </View>
                <RefreshButton loading={syncing} onPress={() => void handleSync(true)} />
              </View>

              {table.empty ? (
                <EmptyState title="Sin posiciones" detail="La copia guardada todavía no tiene tabla de posiciones." />
              ) : (
                <Card style={styles.table}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View>
                      <View style={[styles.row, styles.head]}>
                        <AppText variant="label" style={styles.pos}> </AppText>
                        <AppText variant="label" style={styles.team}>Equipo</AppText>
                        {columns.map((column) => (
                          <AppText key={column.key} variant="label" style={styles.num}>{column.label}</AppText>
                        ))}
                      </View>
                      {table.rows.map((row, i) => (
                        <View key={row.team.id} style={[styles.row, i > 0 && styles.divider]}>
                          <AppText style={styles.pos}>{row.position}</AppText>
                          <View style={[styles.team, styles.teamCell]}>
                            <TeamBadge team={row.team} size={30} />
                            <AppText style={styles.teamName} numberOfLines={1}>{row.team.name}</AppText>
                          </View>
                          {columns.map((column) => (
                            <AppText
                              key={column.key}
                              style={[styles.num, column.key === 'points' && styles.points]}>
                              {row[column.key]}
                            </AppText>
                          ))}
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                </Card>
              )}

              <AppText variant="muted" style={styles.italic}>
                Última actualización: {table.lastUpdate}
              </AppText>
            </>
          );
        }}
      </ReadBoundary>

      <DataAttribution />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  headerText: { flex: 1, minWidth: 160 },
  table: { padding: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12 },
  head: { backgroundColor: colors.surfaceRaised },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pos: { width: 28, fontSize: 18 },
  team: { width: 150 },
  teamCell: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  teamName: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  num: { width: 42, textAlign: 'center', fontSize: 17, color: colors.text },
  points: { fontFamily: fonts.displayHeavy, fontSize: 21 },
  italic: { fontStyle: 'italic' },
});
