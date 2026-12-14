import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, Screen, TeamBadge, DataAttribution } from '@/components';
import { ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  EmptyState,
  feedbackFromSnapshotSync,
  loadStandings,
  NotDownloadedState,
  ReadBoundary,
  SyncFeedbackBanner,
  TournamentHeader,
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

/** Short team label: the API code, or the first 3 letters of the name when the code is empty. */
function teamCode(team: { name: string; code: string }): string {
  const code = team.code.trim();
  return (code || team.name.trim().slice(0, 3)).toUpperCase();
}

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
      <AppHeader title="Tabla de posiciones" showBack backHref="/torneos" />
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
              <TournamentHeader
                name={table.tournamentName}
                lastUpdate={table.lastUpdate}
                syncing={syncing}
                onRefresh={() => void handleSync(true)}
              />

              {table.empty ? (
                <EmptyState title="Sin posiciones" detail="La copia guardada todavía no tiene tabla de posiciones." />
              ) : (
                <Card style={styles.table}>
                  <View style={[styles.row, styles.head]}>
                    <AppText variant="label" style={styles.pos}> </AppText>
                    <AppText variant="label" style={styles.team}>Equipo</AppText>
                    {columns.map((column) => (
                      <AppText
                        key={column.key}
                        variant="label"
                        numberOfLines={1}
                        style={[styles.num, column.key === 'points' && styles.pointsCol]}>
                        {column.label}
                      </AppText>
                    ))}
                  </View>
                  {table.rows.map((row, i) => (
                    <View
                      key={row.team.id}
                      accessible
                      accessibilityLabel={`${row.position}. ${row.team.name}, ${row.played} partidos jugados, ${row.points} puntos, diferencia de goles ${row.goalDifference}`}
                      style={[styles.row, i > 0 && styles.divider]}>
                      <AppText style={styles.pos}>{row.position}</AppText>
                      <View style={[styles.team, styles.teamCell]}>
                        <TeamBadge team={row.team} size={24} />
                        <AppText style={styles.teamName} numberOfLines={1}>{teamCode(row.team)}</AppText>
                      </View>
                      {columns.map((column) => (
                        <AppText
                          key={column.key}
                          numberOfLines={1}
                          style={[styles.num, column.key === 'points' && styles.points]}>
                          {row[column.key]}
                        </AppText>
                      ))}
                    </View>
                  ))}
                </Card>
              )}
            </>
          );
        }}
      </ReadBoundary>

      <DataAttribution />
    </Screen>
  );
}

const styles = StyleSheet.create({
  table: { padding: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8 },
  head: { backgroundColor: colors.surfaceRaised },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  pos: { width: 20, fontSize: 14 },
  team: { flex: 1, minWidth: 64 },
  teamCell: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teamName: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  num: { width: 26, textAlign: 'center', fontSize: 14, color: colors.text },
  pointsCol: { width: 34 },
  points: { width: 34, fontFamily: fonts.displayHeavy, fontSize: 16 },
});
