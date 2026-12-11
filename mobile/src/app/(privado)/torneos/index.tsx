import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Brand, Card, HeroBanner, PrimaryButton, Screen, SectionTitle, TeamBadge } from '@/components';
import { useSession } from '@/features/auth';
import { EmptyState, loadHome, NotDownloadedState, ReadBoundary, useLocalRead } from '@/features/torneos';
import { colors, radii } from '@/theme';

export default function Torneos() {
  const router = useRouter();
  const { firstDownloadPending, dismissFirstDownload } = useSession();
  const read = useLocalRead(loadHome, []);

  function openCalendar(torneoId: string) {
    router.push({ pathname: '/torneos/[torneoId]/calendario', params: { torneoId } });
  }

  return (
    <Screen>
      <Brand />

      {firstDownloadPending ? (
        <Card style={styles.download}>
          <AppText variant="section">Descarga el torneo</AppText>
          <AppText variant="muted">
            Guarda el calendario y la tabla en tu teléfono para consultarlos sin conexión.
          </AppText>
          {/* Placeholder: the real download is issue #12. */}
          <PrimaryButton label="Descargar (próximamente)" icon="download-outline" disabled onPress={() => {}} />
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
                detail="Cuando descargues tus torneos aparecerán aquí y podrás abrirlos sin conexión."
              />
            );
          }
          const { featured } = home;
          return (
            <>
              <SectionTitle>Mis torneos</SectionTitle>
              {home.tournaments.map((tournament) => (
                <Pressable
                  key={tournament.id}
                  accessibilityRole="button"
                  accessibilityLabel={tournament.name}
                  onPress={() => openCalendar(tournament.id)}>
                  <HeroBanner height={featured?.tournament.id === tournament.id ? 190 : 120}>
                    <View style={styles.heroTitle}>
                      <Ionicons name="trophy-outline" size={44} color={colors.accent} />
                      <View style={styles.heroText}>
                        <AppText variant="heading">{tournament.name}</AppText>
                        <AppText variant="label">
                          {tournament.lastUpdate ? `Actualizado: ${tournament.lastUpdate}` : 'Aún sin descargar'}
                        </AppText>
                      </View>
                    </View>
                  </HeroBanner>
                </Pressable>
              ))}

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
                <NotDownloadedState />
              )}
            </>
          );
        }}
      </ReadBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroTitle: { position: 'absolute', left: 16, bottom: 14, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radii.sm },
  heroText: { flex: 1 },
  download: { gap: 12 },
  later: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  match: { gap: 12 },
  versus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  team: { alignItems: 'center', gap: 6, flex: 1 },
  when: { textAlign: 'center' },
});
