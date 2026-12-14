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
  SyncFeedbackBanner,
  TournamentHeader,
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
              <TournamentHeader
                name={calendar.tournamentName}
                lastUpdate={calendar.lastUpdate}
                syncing={syncing}
                onRefresh={() => void handleSync(true)}
              />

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
                          <AppText
                            variant="muted"
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                            style={styles.status}>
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
  round: { gap: 8 },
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
