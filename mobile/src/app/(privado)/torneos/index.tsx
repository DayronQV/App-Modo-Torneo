import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Brand, Card, HeroPhoto, PrimaryButton, Screen, SectionTitle, TeamBadge, DataAttribution } from '@/components';
import { useSession } from '@/features/auth';
import { ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  EmptyState,
  feedbackFromCatalogSync,
  feedbackFromSnapshotSync,
  loadHome,
  NotDownloadedState,
  ReadBoundary,
  RefreshButton,
  SyncFeedbackBanner,
  useLocalRead,
  useTournamentSync,
  type SyncFeedback,
} from '@/features/torneos';
import { colors, radii } from '@/theme';

export default function Torneos() {
  const router = useRouter();
  const { firstDownloadPending, dismissFirstDownload } = useSession();
  const { state: connectivity } = useConnectivity();
  const { syncingCatalog, isSyncingTournament, initialDownload, refreshHome, syncTournament } = useTournamentSync();
  const read = useLocalRead(loadHome, []);
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);
  const autoTriggered = useRef(false);

  const hasCachedData = read.state.kind === 'ok' && read.state.value.tournaments.length > 0;
  const featuredLastUpdate = read.state.kind === 'ok' ? read.state.value.featured?.tournament.lastUpdate ?? null : null;

  const runInitialDownload = useCallback(async () => {
    setFeedback(null);
    const result = await initialDownload();
    if (result.status === 'ok') {
      const snapshotFailed = result.snapshot && result.snapshot.status === 'error';
      if (!snapshotFailed) {
        dismissFirstDownload();
      }
      if (result.tournaments.length === 0) {
        setFeedback({ tone: 'ok', message: 'Tu cuenta aún no tiene torneos asignados.' });
      } else if (result.snapshot) {
        setFeedback(feedbackFromSnapshotSync(result.snapshot, { hasCachedData: false, deviceOnline: connectivity.deviceOnline }));
      } else {
        setFeedback({ tone: 'ok', message: 'Elige un torneo para descargarlo y consultarlo sin conexión.' });
      }
      return;
    }
    setFeedback(feedbackFromCatalogSync(result, { hasCachedData, deviceOnline: connectivity.deviceOnline }));
  }, [initialDownload, dismissFirstDownload, hasCachedData, connectivity.deviceOnline]);

  // After login, fetch the catalog (and snapshot when there is a single tournament) once.
  useEffect(() => {
    if (!firstDownloadPending || autoTriggered.current) return;
    autoTriggered.current = true;
    void runInitialDownload();
  }, [firstDownloadPending, runInitialDownload]);

  async function handleRefresh() {
    setFeedback(null);
    const result = await refreshHome();
    setFeedback(feedbackFromCatalogSync(result, { hasCachedData, deviceOnline: connectivity.deviceOnline }));
  }

  async function handleDownloadTournament(torneoId: string) {
    setFeedback(null);
    const result = await syncTournament(torneoId, { validateSession: true });
    setFeedback(feedbackFromSnapshotSync(result, { hasCachedData: false, deviceOnline: connectivity.deviceOnline }));
  }

  function openCalendar(torneoId: string) {
    router.push({ pathname: '/torneos/[torneoId]/calendario', params: { torneoId } });
  }

  return (
    <Screen>
      <View style={styles.topRow}>
        <Brand />
        <RefreshButton loading={syncingCatalog} onPress={handleRefresh} />
      </View>

      <ConnectivityBanner
        lastUpdate={featuredLastUpdate}
        retrying={syncingCatalog}
        onRetry={() => void handleRefresh()}
      />
      <SyncFeedbackBanner feedback={feedback} />

      {firstDownloadPending ? (
        <Card style={styles.download}>
          <AppText variant="section">Descarga el torneo</AppText>
          <AppText variant="muted">
            Guarda el calendario y la tabla en tu teléfono para consultarlos sin conexión.
          </AppText>
          <PrimaryButton
            label={syncingCatalog ? 'Descargando…' : 'Descargar ahora'}
            icon="download-outline"
            disabled={syncingCatalog}
            onPress={() => void runInitialDownload()}
          />
          <Pressable accessibilityRole="button" onPress={dismissFirstDownload} style={styles.later}>
            <AppText variant="label">Más tarde</AppText>
          </Pressable>
        </Card>
      ) : null}

      <ReadBoundary read={read} reload={read.reload}>
        {(home) => {
          if (home.tournaments.length === 0) {
            return (
              <EmptyState
                title="Sin torneos guardados"
                detail="Pulsa Actualizar cuando tengas conexión para descargar tus torneos y consultarlos sin red."
              />
            );
          }
          const { featured } = home;
          const firstUndownloaded = home.tournaments.find((item) => !item.downloaded);
          return (
            <>
              <SectionTitle>Mis torneos</SectionTitle>
              {home.tournaments.map((tournament) => {
                const syncing = isSyncingTournament(tournament.id);
                return (
                  <Pressable
                    key={tournament.id}
                    accessibilityRole="button"
                    accessibilityLabel={tournament.name}
                    onPress={() => openCalendar(tournament.id)}>
                    <HeroPhoto
                      source={require('../../../../assets/torneos-balon.webp')}
                      height={featured?.tournament.id === tournament.id ? 190 : 120}>
                      <View style={styles.heroTitle}>
                        <Ionicons name="trophy-outline" size={44} color={colors.accent} />
                        <View style={styles.heroText}>
                          <AppText variant="heading" numberOfLines={2} style={styles.heroShadow}>
                            {tournament.name}
                          </AppText>
                          <AppText variant="label" numberOfLines={1} style={[styles.heroShadow, styles.heroDate]}>
                            {syncing
                              ? 'Descargando copia local…'
                              : tournament.lastUpdate
                                ? `Actualizado: ${tournament.lastUpdate}`
                                : 'Aún sin descargar'}
                          </AppText>
                        </View>
                      </View>
                    </HeroPhoto>
                  </Pressable>
                );
              })}

              {featured ? (
                <>
                  <SectionTitle>Próximo partido</SectionTitle>
                  {featured.next ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: '/torneos/[torneoId]/partidos/[partidoId]',
                          params: { torneoId: featured.tournament.id, partidoId: featured.next!.id },
                        })
                      }>
                      <Card style={styles.match}>
                        <View style={styles.versus}>
                          <View style={styles.team}>
                            <TeamBadge team={featured.next.home} size={64} />
                            <AppText variant="section">{featured.next.home.name}</AppText>
                          </View>
                          <AppText variant="muted">VS</AppText>
                          <View style={styles.team}>
                            <TeamBadge team={featured.next.away} size={64} />
                            <AppText variant="section">{featured.next.away.name}</AppText>
                          </View>
                        </View>
                        <AppText variant="label" style={styles.when}>
                          {featured.next.kickoffWithWeekday}
                        </AppText>
                      </Card>
                    </Pressable>
                  ) : (
                    <EmptyState title="Sin partidos programados" detail="No quedan partidos por jugar en la copia guardada." />
                  )}
                  <PrimaryButton
                    label="Ver calendario"
                    icon="calendar-outline"
                    onPress={() => openCalendar(featured.tournament.id)}
                  />
                </>
              ) : (
                <NotDownloadedState
                  downloading={firstUndownloaded ? isSyncingTournament(firstUndownloaded.id) : syncingCatalog}
                  error={feedback?.tone === 'error' ? feedback.message : null}
                  onDownload={() => {
                    if (firstUndownloaded) {
                      void handleDownloadTournament(firstUndownloaded.id);
                    } else {
                      void handleRefresh();
                    }
                  }}
                />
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
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroTitle: { position: 'absolute', left: 16, bottom: 14, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radii.sm },
  heroText: { flex: 1 },
  heroShadow: { textShadowColor: 'rgba(0, 0, 0, 0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  heroDate: { color: colors.text },
  download: { gap: 12 },
  later: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  match: { gap: 12 },
  versus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  team: { alignItems: 'center', gap: 6, flex: 1 },
  when: { textAlign: 'center' },
});
