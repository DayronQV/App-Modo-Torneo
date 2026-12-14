import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import { colors, minTouchSize, radii, spacing } from '@/theme';
import { useConnectivity } from './ConnectivityProvider';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Visible connectivity/outage banner that clearly distinguishes:
 * - Sin Internet (device offline)
 * - Servidor no disponible (Internet active, FastAPI unreachable / timeout / 5xx)
 * - Respuesta inesperada (invalid server response)
 * Always preserves cached data visibility and shows a retry action.
 */
export function ConnectivityBanner({
  lastUpdate,
  onRetry,
  retrying = false,
}: {
  lastUpdate?: string | null;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const { state } = useConnectivity();
  if (state.serviceState === 'ok' || state.serviceState === 'unknown') {
    return null;
  }

  let icon: IconName = 'cloud-offline-outline';
  let title = 'Sin Internet';
  let subtitle = 'Consultando datos guardados en el teléfono.';

  if (state.serviceState === 'server-unavailable') {
    icon = 'server-outline';
    title = 'Servidor no disponible';
    subtitle = 'Hay conexión a Internet, pero la API no responde. Consultando datos guardados.';
  } else if (state.serviceState === 'invalid-response') {
    icon = 'warning-outline';
    title = 'Respuesta inesperada';
    subtitle = 'El servidor devolvió un formato inválido. Se conservan los datos guardados.';
  }

  return (
    <View style={styles.box} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <View style={styles.topRow}>
        <Ionicons name={icon} size={26} color={colors.warningText} />
        <View style={styles.texts}>
          <AppText style={styles.title}>{title}</AppText>
          <AppText style={styles.detail}>{subtitle}</AppText>
          {lastUpdate ? (
            <AppText style={styles.stamp}>Última actualización: {lastUpdate}</AppText>
          ) : null}
        </View>
      </View>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={retrying ? 'Reintentando conexión' : 'Reintentar'}
          accessibilityState={{ disabled: retrying }}
          disabled={retrying}
          onPress={onRetry}
          style={({ pressed }) => [styles.retry, (pressed || retrying) && styles.dimmed]}>
          <Ionicons name="refresh-outline" size={18} color={colors.warningText} />
          <AppText style={styles.retryText}>{retrying ? 'Reintentando…' : 'Reintentar'}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningBackground,
  },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.warningText, fontSize: 17, fontWeight: '700' },
  detail: { color: colors.warningText, fontSize: 14 },
  stamp: { color: colors.warningText, fontSize: 13, fontStyle: 'italic', marginTop: 2 },
  retry: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: minTouchSize - 8,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.warningText,
  },
  retryText: { color: colors.warningText, fontSize: 14, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
});
