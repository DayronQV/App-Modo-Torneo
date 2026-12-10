import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, Screen, SectionTitle, TeamBadge } from '@/components';
import { placeholderMatches, placeholderTournament } from '@/data/placeholder';
import { colors, minTouchSize } from '@/theme';

export default function Calendario() {
  const router = useRouter();
  const { torneoId } = useLocalSearchParams<{ torneoId: string }>();
  const rounds = [...new Set(placeholderMatches.map((m) => m.round))];

  return (
    <Screen>
      <AppHeader title="Calendario" showBack backHref="/torneos" />

      <Card style={styles.banner}>
        <Ionicons name="trophy-outline" size={36} color={colors.accent} />
        <AppText variant="section">{placeholderTournament.name}</AppText>
      </Card>

      {rounds.map((round) => (
        <View key={round} style={styles.round}>
          <SectionTitle>{`Jornada ${round}`}</SectionTitle>
          {placeholderMatches
            .filter((m) => m.round === round)
            .map((m) => (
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
                      <AppText style={m.score ? styles.score : styles.time}>
                        {m.score ? `${m.score[0]} – ${m.score[1]}` : m.kickoff}
                      </AppText>
                    </View>
                    {m.score ? <AppText variant="muted">Finalizado</AppText> : null}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: { gap: 10 },
  match: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTouchSize + 24, padding: 12 },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sideEnd: { justifyContent: 'flex-end' },
  name: { fontSize: 17 },
  center: { alignItems: 'center', gap: 4 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  score: { color: colors.accent, fontSize: 20, fontWeight: '700' },
  time: { color: colors.text, fontSize: 13 },
});
