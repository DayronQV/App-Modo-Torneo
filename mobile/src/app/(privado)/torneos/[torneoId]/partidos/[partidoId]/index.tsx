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
  RefreshButton,
  SyncFeedbackBanner,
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
              <Card style={styles.banner}>
                <Ionicons name="trophy-outline" size={32} color={colors.accent} />
                <AppText variant="section" style={styles.bannerTitle}>{detail.tournamentName}</AppText>
                <RefreshButton loading={syncing} onPress={() => void handleSync(true)} />
              </Card>

              <View style={{ gap: 6 }}>
                <SectionTitle>{`Jornada ${match.round}`}</SectionTitle>
                <View style={styles.when}>
                  <Ionicons name="calendar-outline" size={22} color={colors.textMuted} />
                  <AppText variant="label">{match.kickoffWithWeekday}</AppText>
                </View>
              </View>

              <Card style={styles.score}>
                <View style={styles.team}>
                  <TeamBadge team={match.home} size={72} />
                  <AppText variant="section" style={styles.teamName}>{match.home.name}</AppText>
                </View>
                <View style={styles.team}>
                  <AppText style={styles.result}>{match.scoreLabel ?? 'VS'}</AppText>
                  <View style={styles.status}>
                    <AppText variant="label">{match.statusLabel}</AppText>
                  </View>
                </View>
                <View style={styles.team}>
                  <TeamBadge team={match.away} size={72} />
                  <AppText variant="section" style={styles.teamName}>{match.away.name}</AppText>
                </View>
              </Card>

              <AppText variant="muted" style={styles.updated}>Última actualización: {detail.lastUpdate}</AppText>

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
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  bannerTitle: { flex: 1, minWidth: 140 },
  when: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 },
  score: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  team: { flex: 1, alignItems: 'center', gap: 8 },
  teamName: { textAlign: 'center' },
  result: { color: colors.accent, fontFamily: fonts.displayHeavy, fontSize: fontSizes.score },
  status: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceRaised },
  updated: { fontStyle: 'italic' },
});
