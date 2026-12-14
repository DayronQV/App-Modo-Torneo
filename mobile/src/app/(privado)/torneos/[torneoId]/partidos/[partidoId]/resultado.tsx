import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppHeader, AppText, PrimaryButton, Screen, TeamBadge } from '@/components';
import { useSession } from '@/features/auth';
import { api } from '@/data/remote';
import { classifyApiError, ConnectivityBanner, useConnectivity } from '@/features/diagnostics';
import {
  clampGoals,
  createResultSubmitter,
  describeOutcome,
  EmptyState,
  loadMatchDetail,
  MAX_GOALS,
  MIN_GOALS,
  NotDownloadedState,
  ReadBoundary,
  useLocalRead,
  useTournamentSync,
  validateScore,
  type MatchView,
  type OutcomeMessage,
  type ScoreFieldErrors,
  type SubmitOutcome,
} from '@/features/torneos';
import { colors, fonts, minTouchSize, radii, spacing } from '@/theme';

/** Height of the +/- control; the separator uses it to stay vertically centered. */
const STEPPER_HEIGHT = minTouchSize + 4;

function Stepper({
  label,
  value,
  onChange,
  disabled,
  error,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled: boolean;
  error?: string;
}) {
  return (
    <View style={styles.stepperCol}>
      <View style={[styles.stepper, error ? styles.stepperError : null, disabled && styles.dimmed]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Restar gol de ${label}`}
          accessibilityState={{ disabled: disabled || value <= MIN_GOALS }}
          disabled={disabled || value <= MIN_GOALS}
          onPress={() => onChange(clampGoals(value - 1))}
          style={styles.stepButton}>
          <Ionicons name="remove" size={24} color={colors.text} />
        </Pressable>
        <AppText accessibilityLabel={`Goles de ${label}: ${value}`} style={styles.value}>
          {value}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sumar gol de ${label}`}
          accessibilityState={{ disabled: disabled || value >= MAX_GOALS }}
          disabled={disabled || value >= MAX_GOALS}
          onPress={() => onChange(clampGoals(value + 1))}
          style={styles.stepButton}>
          <Ionicons name="add" size={24} color={colors.text} />
        </Pressable>
      </View>
      {error ? <AppText style={styles.fieldError}>{error}</AppText> : null}
    </View>
  );
}

function OutcomeBanner({ message }: { message: OutcomeMessage }) {
  const palette =
    message.tone === 'ok' ? styles.outcomeOk : message.tone === 'warning' ? styles.outcomeWarning : styles.outcomeError;
  const icon = message.tone === 'ok' ? 'checkmark-circle-outline' : 'alert-circle-outline';
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.outcome, palette]}>
      <Ionicons name={icon} size={22} color={message.tone === 'ok' ? colors.accent : colors.warningText} />
      <View style={styles.outcomeBody}>
        <AppText style={styles.outcomeTitle}>{message.title}</AppText>
        <AppText style={styles.outcomeText}>{message.message}</AppText>
      </View>
    </View>
  );
}

function ResultForm({
  tournamentId,
  tournamentName,
  match,
}: {
  tournamentId: string;
  tournamentName: string;
  match: MatchView;
}) {
  const router = useRouter();
  const { session, invalidateIfUnauthorized } = useSession();
  const { state: connectivity, reportSuccess, reportFailure } = useConnectivity();
  const { syncTournament } = useTournamentSync();
  const [home, setHome] = useState(match.homeGoals ?? 0);
  const [away, setAway] = useState(match.awayGoals ?? 0);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ScoreFieldErrors>({});

  // The submitter keeps the in-flight guard; it reads fresh values through this ref.
  const live = useRef({ session, invalidateIfUnauthorized, connectivity, reportSuccess, reportFailure, syncTournament });
  live.current = { session, invalidateIfUnauthorized, connectivity, reportSuccess, reportFailure, syncTournament };

  const submitter = useRef(
    createResultSubmitter({
      saveResult: async (request) => {
        const current = live.current;
        const started = Date.now();
        try {
          const response = await api.saveResult(tournamentId, match.id, request, { token: current.session?.token });
          current.reportSuccess('PUT /resultado', Date.now() - started);
          return response;
        } catch (error) {
          await current.reportFailure('PUT /resultado', error, Date.now() - started);
          await current.invalidateIfUnauthorized(error);
          throw error;
        }
      },
      refresh: () => live.current.syncTournament(tournamentId, { validateSession: false }),
      classify: (error) => classifyApiError(error, { deviceOnline: live.current.connectivity.deviceOnline }),
    }),
  ).current;

  // After a refresh (409 or a confirmed save) the stored match changes: show the current server result.
  useEffect(() => {
    setHome(match.homeGoals ?? 0);
    setAway(match.awayGoals ?? 0);
  }, [match.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmed = outcome?.status === 'confirmed' || outcome?.status === 'confirmed-refresh-pending';
  const locked = submitting || confirmed;
  const message = outcome ? describeOutcome(outcome) : null;

  async function handleConfirm() {
    if (submitter.isSubmitting() || confirmed) return;
    const errors = validateScore({ home, away });
    setFieldErrors(errors);
    if (errors.home || errors.away) return;
    setSubmitting(true);
    setOutcome(null);
    try {
      const result = await submitter.submit({ home, away, version: match.version });
      if (result.status === 'busy') return;
      setOutcome(result);
      setFieldErrors(result.status === 'invalid-fields' ? result.fields : {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <View>
        <AppText variant="label">{tournamentName}</AppText>
        <AppText variant="title" accessibilityRole="header">
          Registrar resultado
        </AppText>
        <AppText variant="muted">
          {`Jornada ${match.round} · ${match.kickoffWithWeekday}`}
          {match.scoreLabel ? ` · Resultado actual ${match.scoreLabel}` : ''}
        </AppText>
      </View>

      <View style={styles.teams}>
        <View style={styles.teamCol}>
          <TeamBadge team={match.home} size={72} />
          <AppText variant="section" numberOfLines={2} style={styles.teamName}>{match.home.name}</AppText>
        </View>
        <View style={styles.teamCol}>
          <TeamBadge team={match.away} size={72} />
          <AppText variant="section" numberOfLines={2} style={styles.teamName}>{match.away.name}</AppText>
        </View>
      </View>

      <View style={styles.steppers}>
        <Stepper label={match.home.name} value={home} onChange={setHome} disabled={locked} error={fieldErrors.home} />
        <View style={styles.separator}>
          <AppText style={styles.separatorText}>–</AppText>
        </View>
        <Stepper label={match.away.name} value={away} onChange={setAway} disabled={locked} error={fieldErrors.away} />
      </View>

      <AppText variant="muted" style={styles.hint}>
        El servidor actualizará la tabla al confirmar.
      </AppText>

      {message ? <OutcomeBanner message={message} /> : null}

      {submitting ? (
        <View accessibilityLiveRegion="polite" style={styles.progress}>
          <ActivityIndicator size="small" color={colors.accent} />
          <AppText variant="muted">Enviando al servidor…</AppText>
        </View>
      ) : null}

      {confirmed ? (
        <PrimaryButton
          label="Volver al partido"
          icon="arrow-back-outline"
          onPress={() =>
            router.replace({
              pathname: '/torneos/[torneoId]/partidos/[partidoId]',
              params: { torneoId: tournamentId, partidoId: match.id },
            })
          }
        />
      ) : (
        <PrimaryButton
          label={submitting ? 'Enviando…' : outcome?.status === 'not-confirmed' ? 'Reintentar' : 'Confirmar marcador'}
          disabled={submitting}
          onPress={() => void handleConfirm()}
        />
      )}
    </>
  );
}

export default function RegistrarResultado() {
  const { torneoId, partidoId } = useLocalSearchParams<{ torneoId: string; partidoId: string }>();
  const { isOrganizer } = useSession();
  const read = useLocalRead((repository) => loadMatchDetail(repository, torneoId, partidoId), [torneoId, partidoId]);
  const lastUpdate =
    read.state.kind === 'ok' && read.state.value.state === 'ready' ? read.state.value.lastUpdate : null;

  // Only organizers register results; the server enforces it again.
  if (!isOrganizer) {
    return <Redirect href={{ pathname: '/torneos/[torneoId]/partidos/[partidoId]', params: { torneoId, partidoId } }} />;
  }

  return (
    <Screen>
      <AppHeader
        showBack
        backHref={{ pathname: '/torneos/[torneoId]/partidos/[partidoId]', params: { torneoId, partidoId } }}
      />
      <ConnectivityBanner lastUpdate={lastUpdate} />
      <ReadBoundary read={read} reload={read.reload}>
        {(detail) => {
          if (detail.state === 'not-downloaded') return <NotDownloadedState />;
          if (detail.state === 'not-found') {
            return <EmptyState title="Partido no encontrado" detail="Este partido no está en la copia guardada." />;
          }
          return <ResultForm tournamentId={torneoId} tournamentName={detail.tournamentName} match={detail.match} />;
        }}
      </ReadBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Each team gets its own half; the separator sits between the steppers, centered on their height.
  teams: { flexDirection: 'row', gap: spacing.sm },
  teamCol: { flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', gap: 6 },
  teamName: { alignSelf: 'stretch', textAlign: 'center', lineHeight: 22 },
  steppers: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  separator: { width: 20, height: STEPPER_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  separatorText: { color: colors.text, fontFamily: fonts.displayHeavy, fontSize: 24, includeFontPadding: false },
  stepperCol: { flex: 1, flexBasis: 0, minWidth: 0, gap: 4, alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  stepperError: { borderColor: colors.errorBorder },
  dimmed: { opacity: 0.6 },
  stepButton: { width: minTouchSize, height: STEPPER_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 36, textAlign: 'center', color: colors.text, fontFamily: fonts.displayHeavy, fontSize: 34 },
  fieldError: { color: colors.errorText, fontSize: 12, maxWidth: 140, textAlign: 'center' },
  hint: { textAlign: 'center', fontStyle: 'italic' },
  progress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  outcome: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radii.sm, borderWidth: 1 },
  outcomeOk: { borderColor: colors.accent, backgroundColor: colors.surface },
  outcomeWarning: { borderColor: colors.warningBorder, backgroundColor: colors.warningBackground },
  outcomeError: { borderColor: colors.errorBorder, backgroundColor: colors.warningBackground },
  outcomeBody: { flex: 1, gap: 2 },
  outcomeTitle: { color: colors.text, fontWeight: '700', fontSize: 15 },
  outcomeText: { color: colors.text, fontSize: 14 },
});
