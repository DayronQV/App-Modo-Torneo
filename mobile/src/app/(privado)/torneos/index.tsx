import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText, Brand, Card, HeroBanner, PrimaryButton, Screen, SectionTitle, TeamBadge } from '@/components';
import { placeholderMatches, placeholderTournament } from '@/data/placeholder';
import { useSession } from '@/features/auth';
import { colors, radii } from '@/theme';

export default function Torneos() {
  const router = useRouter();
  const { firstDownloadPending, dismissFirstDownload } = useSession();
  const torneoId = placeholderTournament.id;
  const next = placeholderMatches[0];

  function openCalendar() {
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

      <Pressable accessibilityRole="button" accessibilityLabel={placeholderTournament.name} onPress={openCalendar}>
        <HeroBanner height={190}>
          <View style={styles.heroTitle}>
            <Ionicons name="trophy-outline" size={44} color={colors.accent} />
            <AppText variant="heading" style={styles.heroText}>
              {placeholderTournament.name}
            </AppText>
          </View>
        </HeroBanner>
      </Pressable>

      <SectionTitle>Próximo partido</SectionTitle>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: '/torneos/[torneoId]/partidos/[partidoId]',
            params: { torneoId, partidoId: next.id },
          })
        }>
        <Card style={styles.match}>
          <View style={styles.versus}>
            <View style={styles.team}>
              <TeamBadge team={next.home} size={64} />
              <AppText variant="section">{next.home.name}</AppText>
            </View>
            <AppText variant="muted">VS</AppText>
            <View style={styles.team}>
              <TeamBadge team={next.away} size={64} />
              <AppText variant="section">{next.away.name}</AppText>
            </View>
          </View>
          <AppText variant="label" style={styles.when}>
            Jue 10 dic · 16:00
          </AppText>
        </Card>
      </Pressable>

      <PrimaryButton label="Ver calendario" icon="calendar-outline" onPress={openCalendar} />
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
  team: { alignItems: 'center', gap: 6 },
  when: { textAlign: 'center' },
});
