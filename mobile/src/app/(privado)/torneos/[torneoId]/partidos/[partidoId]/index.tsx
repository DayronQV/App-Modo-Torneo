import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, PrimaryButton, Screen, SectionTitle, TeamBadge } from '@/components';
import { findMatch, placeholderTournament } from '@/data/placeholder';
import { useSession } from '@/features/auth';
import { colors, fonts, fontSizes } from '@/theme';

export default function DetallePartido() {
  const router = useRouter();
  const { isOrganizer } = useSession();
  const { torneoId, partidoId } = useLocalSearchParams<{ torneoId: string; partidoId: string }>();
  const match = findMatch(partidoId);

  return (
    <Screen>
      <AppHeader
        title="Detalle del partido"
        showBack
        backHref={{ pathname: '/torneos/[torneoId]/calendario', params: { torneoId } }}
      />

      <Card style={styles.banner}>
        <Ionicons name="trophy-outline" size={32} color={colors.accent} />
        <AppText variant="section">{placeholderTournament.name}</AppText>
      </Card>

      <View style={{ gap: 6 }}>
        <SectionTitle>{`Jornada ${match.round}`}</SectionTitle>
        <View style={styles.when}>
          <Ionicons name="calendar-outline" size={22} color={colors.textMuted} />
          <AppText variant="label">{match.kickoff}</AppText>
        </View>
      </View>

      <Card style={styles.score}>
        <View style={styles.team}>
          <TeamBadge team={match.home} size={72} />
          <AppText variant="section">{match.home.name}</AppText>
        </View>
        <View style={styles.team}>
          <AppText style={styles.result}>{match.score ? `${match.score[0]} – ${match.score[1]}` : 'VS'}</AppText>
          <View style={styles.status}>
            <AppText variant="label">{match.score ? 'Finalizado' : 'Programado'}</AppText>
          </View>
        </View>
        <View style={styles.team}>
          <TeamBadge team={match.away} size={72} />
          <AppText variant="section">{match.away.name}</AppText>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  when: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 },
  score: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  team: { flex: 1, alignItems: 'center', gap: 8 },
  result: { color: colors.accent, fontFamily: fonts.displayHeavy, fontSize: fontSizes.score },
  status: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceRaised },
});
