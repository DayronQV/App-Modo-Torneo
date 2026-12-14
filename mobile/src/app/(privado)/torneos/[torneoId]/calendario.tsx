import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, Screen, SectionTitle, TeamBadge, DataAttribution } from '@/components';
import { ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  EmptyState,
  feedbackFromSnapshotSync,
  loadCalendar,
  NotDownloadedState,
  ReadBoundary,
  RefreshButton,
  SyncFeedbackBanner,
  useLocalRead,
  useTournamentSync,
  type SyncFeedback,
} from '@/features/torneos';
import { colors, minTouchSize } from '@/theme';

export default function Calendario() {
  const router = useRouter();
  const { torneoId } = useLocalSearchParams<{ torneoId: string }>();
  const read = useLocalRead((repository) => loadCalendar(repository, torneoId), [torneoId]);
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
      <AppHeader title="Calendario" showBack backHref="/torneos" />
      <ConnectivityBanner
        lastUpdate={lastUpdate}
        retrying={syncing}
        onRetry={torneoId ? () => void handleSync(lastUpdate !== null) : undefined}
      />
      <SyncFeedbackBanner feedback={feedback} />

      <ReadBoundary read={read} reload={read.reload}>
        {(calendar) => {
          if (calendar.state === 'not-downloaded') {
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
              <Card style={styles.banner}>
                <Ionicons name="trophy-outline" size={36} color={colors.accent} />
                <View style={styles.bannerText}>
                  <AppText variant="section">{calendar.tournamentName}</AppText>
                  <AppText variant="muted">Última actualización: {calendar.lastUpdate}</AppText>
                </View>
                <RefreshButton loading={syncing} onPress={() => void handleSync(true)} />
              </Card>

              {calendar.empty ? (
                <EmptyState title="Sin partidos" detail="Este torneo todavía no tiene partidos en la copia guardada." />
              ) : null}

              {calendar.rounds.map((round) => (
                <View key={round.number} style={styles.round}>
                  <SectionTitle>{`Jornada ${round.number}`}</SectionTitle>
                  {round.matches.map((m) => (
                    <Pressable
                      key={m.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${m.home.name} contra ${m.away.name}`}
                      onPress={() =>
                        router.push({
                          pathname: '/torneos/[torneoId]/partidos/[partidoId]',
                          params: { torneoId, partidoId: m.id },
                        })
                      }>
                      <Card style={styles.match}>
                        <View style={styles.side}>
                          <TeamBadge team={m.home} />
                          <AppText variant="section" style={styles.name}>{m.home.name}</AppText>
                        </View>
                        <View style={styles.center}>
                          <View style={styles.pill}>
                            <AppText style={m.scoreLabel ? styles.score : styles.time}>
                              {m.scoreLabel ?? m.kickoff}
                            </AppText>
                          </View>
                          <AppText variant="muted">{m.statusLabel}</AppText>
                        </View>
                        <View style={[styles.side, styles.sideEnd]}>
                          <AppText variant="section" style={styles.name}>{m.away.name}</AppText>
                          <TeamBadge team={m.away} />
                        </View>
                      </Card>
                    </Pressable>
                  ))}
                </View>
              ))}
            </>
          );
        }}
      </ReadBoundary>

      <DataAttribution />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  bannerText: { flex: 1, minWidth: 160 },
  round: { gap: 10 },
  match: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTouchSize + 24, padding: 12 },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sideEnd: { justifyContent: 'flex-end' },
  name: { fontSize: 17, flexShrink: 1 },
  center: { alignItems: 'center', gap: 4 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  score: { color: colors.accent, fontSize: 20, fontWeight: '700' },
  time: { color: colors.text, fontSize: 13 },
});
