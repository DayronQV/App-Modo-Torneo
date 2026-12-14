import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader, Screen, DataAttribution } from '@/components';
import { ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  EmptyState,
  feedbackFromSnapshotSync,
  loadCalendar,
  MatchRow,
  NotDownloadedState,
  ReadBoundary,
  resolveSelectedRound,
  roundNavigation,
  RoundSelector,
  SyncFeedbackBanner,
  TournamentHeader,
  useLocalRead,
  useTournamentSync,
  type SyncFeedback,
} from '@/features/torneos';
import { spacing } from '@/theme';

export default function Calendario() {
  const router = useRouter();
  const { torneoId } = useLocalSearchParams<{ torneoId: string }>();
  const read = useLocalRead((repository) => loadCalendar(repository, torneoId), [torneoId]);
  const { state: connectivity } = useConnectivity();
  const { isSyncingTournament, syncTournament } = useTournamentSync();
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);
  const syncing = isSyncingTournament(torneoId);
  const ready = read.state.kind === 'ok' && read.state.value.state === 'ready' ? read.state.value : null;
  const lastUpdate = ready ? ready.lastUpdate : null;

  // The user's pick is tied to the tournament; reloads after a sync keep it while that round still exists.
  const [choice, setChoice] = useState<{ torneoId: string | undefined; round: number } | null>(null);
  const roundNumbers = useMemo(() => (ready ? ready.rounds.map((round) => round.number) : []), [ready]);
  const activeRound = resolveSelectedRound(
    roundNumbers,
    choice && choice.torneoId === torneoId ? choice.round : null,
    ready ? ready.defaultRound : null,
  );
  const navigation = roundNavigation(roundNumbers, activeRound);
  const selectRound = useCallback((round: number) => setChoice({ torneoId, round }), [torneoId]);

  const openMatch = useCallback(
    (partidoId: string) =>
      router.push({ pathname: '/torneos/[torneoId]/partidos/[partidoId]', params: { torneoId, partidoId } }),
    [router, torneoId],
  );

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

              {activeRound !== null ? (
                <RoundSelector
                  current={activeRound}
                  previous={navigation.previous}
                  next={navigation.next}
                  last={navigation.last}
                  onSelect={selectRound}
                />
              ) : null}

              {calendar.rounds
                .filter((round) => round.number === activeRound)
                .map((round) => (
                  <View key={round.number} style={styles.round}>
                    {round.matches.map((m) => (
                      <MatchRow key={m.id} match={m} onOpen={openMatch} />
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
  round: { gap: spacing.sm },
});
