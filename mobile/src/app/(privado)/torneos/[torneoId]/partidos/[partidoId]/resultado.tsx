import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppHeader, AppText, PrimaryButton, Screen, TeamBadge } from '@/components';
import { useSession } from '@/features/auth';
import { EmptyState, loadMatchDetail, NotDownloadedState, ReadBoundary, useLocalRead, type MatchView } from '@/features/torneos';
import { colors, fonts, minTouchSize, radii } from '@/theme';

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Restar gol de ${label}`}
        onPress={() => onChange(Math.max(0, value - 1))}
        style={styles.stepButton}>
        <Ionicons name="remove" size={24} color={colors.text} />
      </Pressable>
      <AppText accessibilityLabel={`Goles de ${label}: ${value}`} style={styles.value}>
        {value}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sumar gol de ${label}`}
        onPress={() => onChange(value + 1)}
        style={styles.stepButton}>
        <Ionicons name="add" size={24} color={colors.text} />
      </Pressable>
    </View>
  );
}

function ResultForm({ tournamentName, match }: { tournamentName: string; match: MatchView }) {
  // match.id and match.version are what the server-confirmed registration (issue #14) will send.
  const [home, setHome] = useState(match.homeGoals ?? 0);
  const [away, setAway] = useState(match.awayGoals ?? 0);

  return (
    <>
      <View>
        <AppText variant="label">{tournamentName}</AppText>
        <AppText variant="title" accessibilityRole="header">
          Registrar resultado
        </AppText>
      </View>

      <View style={styles.teams}>
        <View style={styles.teamCol}>
          <TeamBadge team={match.home} size={88} />
          <AppText variant="heading">{match.home.name}</AppText>
        </View>
        <View style={styles.teamCol}>
          <TeamBadge team={match.away} size={88} />
          <AppText variant="heading">{match.away.name}</AppText>
        </View>
      </View>

      <View style={styles.steppers}>
        <Stepper label={match.home.name} value={home} onChange={setHome} />
        <AppText variant="heading">–</AppText>
        <Stepper label={match.away.name} value={away} onChange={setAway} />
      </View>

      <AppText variant="muted" style={styles.hint}>
        El servidor actualizará la tabla al confirmar.
      </AppText>

      {/* The server confirmation and the organizer permission arrive with issue #14. */}
      <PrimaryButton label="Confirmar marcador" disabled onPress={() => {}} />
      <AppText variant="muted" style={styles.hint}>
        El registro se habilitará al conectar con el servidor.
      </AppText>
    </>
  );
}

export default function RegistrarResultado() {
  const { torneoId, partidoId } = useLocalSearchParams<{ torneoId: string; partidoId: string }>();
  const { isOrganizer } = useSession();
  const read = useLocalRead((repository) => loadMatchDetail(repository, torneoId, partidoId), [torneoId, partidoId]);

  // Only organizers register results; the server enforces it again (issue #14).
  if (!isOrganizer) {
    return <Redirect href={{ pathname: '/torneos/[torneoId]/partidos/[partidoId]', params: { torneoId, partidoId } }} />;
  }

  return (
    <Screen>
      <AppHeader
        showBack
        backHref={{ pathname: '/torneos/[torneoId]/partidos/[partidoId]', params: { torneoId, partidoId } }}
      />
      <ReadBoundary read={read} reload={read.reload}>
        {(detail) => {
          if (detail.state === 'not-downloaded') return <NotDownloadedState />;
          if (detail.state === 'not-found') {
            return <EmptyState title="Partido no encontrado" detail="Este partido no está en la copia guardada." />;
          }
          return <ResultForm tournamentName={detail.tournamentName} match={detail.match} />;
        }}
      </ReadBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  teams: { flexDirection: 'row', justifyContent: 'space-around' },
  teamCol: { alignItems: 'center', gap: 8 },
  steppers: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  stepButton: { width: minTouchSize, height: minTouchSize + 8, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 40, textAlign: 'center', color: colors.text, fontFamily: fonts.displayHeavy, fontSize: 40 },
  hint: { textAlign: 'center', fontStyle: 'italic' },
});
