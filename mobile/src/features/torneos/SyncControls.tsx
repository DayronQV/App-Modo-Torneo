import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import { classifyApiError } from '@/features/diagnostics';
import { colors, minTouchSize, radii, spacing } from '@/theme';
import type { CatalogSyncResult, SnapshotSyncResult } from './syncManager';

export type SyncFeedback =
  | { tone: 'ok'; message: string }
  | { tone: 'error'; title?: string; message: string };

/** Maps a snapshot sync result into user-facing feedback while cached data stays visible. */
export function feedbackFromSnapshotSync(
  result: SnapshotSyncResult,
  options: { hasCachedData?: boolean; deviceOnline?: boolean | null } = {},
): SyncFeedback | null {
  switch (result.status) {
    case 'ok':
      return result.outcome === 'saved'
        ? { tone: 'ok', message: 'Datos actualizados desde el servidor.' }
        : { tone: 'ok', message: 'Ya tienes la copia más reciente.' };
    case 'not-found':
      return {
        tone: 'error',
        title: 'Torneo no disponible',
        message: 'Este torneo ya no está disponible para tu cuenta. Se retiró su copia local.',
      };
    case 'error': {
      const classified = classifyApiError(result.error, { deviceOnline: options.deviceOnline });
      return {
        tone: 'error',
        title: classified.title,
        message: options.hasCachedData && classified.preserveLocalData
          ? `${classified.message} Se conserva la última copia guardada.`
          : classified.message,
      };
    }
    case 'session-invalid':
    case 'cancelled':
      return null;
  }
}

export function feedbackFromCatalogSync(
  result: CatalogSyncResult,
  options: { hasCachedData?: boolean; deviceOnline?: boolean | null } = {},
): SyncFeedback | null {
  if (result.status === 'ok') {
    if (result.snapshot) {
      return feedbackFromSnapshotSync(result.snapshot, options);
    }
    return { tone: 'ok', message: 'Lista de torneos actualizada.' };
  }
  if (result.status === 'error') {
    const classified = classifyApiError(result.error, { deviceOnline: options.deviceOnline });
    return {
      tone: 'error',
      title: classified.title,
      message: options.hasCachedData && classified.preserveLocalData
        ? `${classified.message} Se conserva la última copia guardada.`
        : classified.message,
    };
  }
  return null;
}

export function RefreshButton({
  loading,
  onPress,
  label = 'Actualizar',
}: {
  loading: boolean;
  onPress: () => void;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={loading ? 'Actualizando datos' : label}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || loading) && styles.dimmed]}>
      {loading ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        <Ionicons name="refresh-outline" size={20} color={colors.accent} />
      )}
      <AppText style={styles.buttonText}>{loading ? 'Actualizando…' : label}</AppText>
    </Pressable>
  );
}

export function SyncFeedbackBanner({ feedback }: { feedback: SyncFeedback | null }) {
  if (!feedback) return null;
  const isError = feedback.tone === 'error';
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, isError ? styles.bannerError : styles.bannerOk]}>
      <Ionicons
        name={isError ? 'alert-circle-outline' : 'checkmark-circle-outline'}
        size={20}
        color={isError ? colors.warningText : colors.accent}
      />
      <View style={styles.bannerBody}>
        {feedback.tone === 'error' && feedback.title ? (
          <AppText style={[styles.bannerTitle, styles.bannerTextError]}>{feedback.title}</AppText>
        ) : null}
        <AppText style={[styles.bannerText, isError ? styles.bannerTextError : styles.bannerTextOk]}>
          {feedback.message}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: minTouchSize,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  dimmed: { opacity: 0.6 },
  buttonText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  bannerOk: {
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  bannerError: {
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningBackground,
  },
  bannerBody: { flex: 1, gap: 2 },
  bannerTitle: { fontSize: 15, fontWeight: '700' },
  bannerText: { fontSize: 14 },
  bannerTextOk: { color: colors.text },
  bannerTextError: { color: colors.warningText },
});
