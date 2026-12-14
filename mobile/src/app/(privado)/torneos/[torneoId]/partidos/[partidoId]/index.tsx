import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, PrimaryButton, Screen, SectionTitle, TeamBadge, DataAttribution } from '@/components';
import { useSession } from '@/features/auth';
import { ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  EmptyState,
  feedbackFromSnapshotSync,
  loadMatchDetail,
  NotDownloadedState,
  ReadBoundary,
  SyncFeedbackBanner,
  TournamentHeader,
  useLocalRead,
  useTournamentSync,
  type SyncFeedback,
} from '@/features/torneos';
import { colors, fonts, fontSizes } from '@/theme';

export default function DetallePartido() {
  const router = useRouter();
  const { isOrganizer } = useSession();
  const { torneoId, partidoId } = useLocalSearchParams<{ torneoId: string; partidoId: string }>();
  const read = useLocalRead((repository) => loadMatchDetail(repository, torneoId, partidoId), [torneoId, partidoId]);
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
      <AppHeader
        title="Detalle del partido"
        showBack
        backHref={{ pathname: '/torneos/[torneoId]/calendario', params: { torneoId } }}
      />
      <ConnectivityBanner
        lastUpdate={lastUpdate}
        retrying={syncing}
        onRetry={torneoId ? () => void handleSync(lastUpdate !== null) : undefined}
      />
      <SyncFeedbackBanner feedback={feedback} />

      <ReadBoundary read={read} reload={read.reload}>
        {(detail) => {
          if (detail.state === 'not-downloaded') {
            return (
              <NotDownloadedState
                downloading={syncing}
                error={feedback?.tone === 'error' ? feedback.message : null}
                onDownload={torneoId ? () => void handleSync(false) : undefined}
              />
            );
          }
          if (detail.state === 'not-found') {
            return (
              <EmptyState
                title="Partido no encontrado"
                detail="Este partido no está en la copia guardada. Vuelve al calendario para elegir otro."
              />
            );
          }
          const { match } = detail;
          return (
            <>
              <TournamentHeader
                name={detail.tournamentName}
                lastUpdate={detail.lastUpdate}
                syncing={syncing}
                onRefresh={() => void handleSync(true)}
              />

              <View style={{ gap: 4 }}>
                <SectionTitle>{`Jornada ${match.round}`}</SectionTitle>
                <View style={styles.when}>
                  <Ionicons name="calendar-outline" size={20} color={colors.textMuted} />
                  <AppText variant="label">{match.kickoffWithWeekday}</AppText>
                </View>
              </View>

              <Card style={styles.score}>
                <View style={styles.team}>
                  <TeamBadge team={match.home} size={56} />
                  <AppText variant="section" numberOfLines={2} style={styles.teamName}>
                    {match.home.name}
                  </AppText>
                </View>
                <View style={styles.center}>
                  <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.result}>
                    {match.scoreLabel ?? 'VS'}
                  </AppText>
                  <View style={styles.status}>
                    <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.statusText}>
                      {match.statusLabel}
                    </AppText>
                  </View>
                </View>
                <View style={styles.team}>
                  <TeamBadge team={match.away} size={56} />
                  <AppText variant="section" numberOfLines={2} style={styles.teamName}>
                    {match.away.name}
                  </AppText>
                </View>
              </Card>

              {/* Organizer-only control, based on the role the server sent at login. */}
              {isOrganizer ? (
                <PrimaryButton
                  label="Editar marcador"
                  icon="create-outline"
                  onPress={() =>
                    router.push({
                      pathname: '/torneos/[torneoId]/partidos/[partidoId]/resultado',
                      params: { torneoId, partidoId },
                    })
                  }
                />
              ) : null}
            </>
          );
        }}
      </ReadBoundary>

      <DataAttribution />
    </Screen>
  );
}

const styles = StyleSheet.create({
  when: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 },
  score: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  team: { flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', gap: 6 },
  teamName: { fontSize: 17, lineHeight: 20, textAlign: 'center', alignSelf: 'stretch' },
  center: { width: 104, alignItems: 'center', gap: 6 },
  result: { color: colors.accent, fontFamily: fonts.displayHeavy, fontSize: fontSizes.score, alignSelf: 'stretch', textAlign: 'center' },
  status: { maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.surfaceRaised },
  statusText: { color: colors.textMuted, fontSize: 13 },
});
