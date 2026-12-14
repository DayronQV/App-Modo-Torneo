import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, Card, PrimaryButton } from '@/components';
import { colors } from '@/theme';
import type { LocalReadState } from './useLocalRead';

type IconName = ComponentProps<typeof Ionicons>['name'];

export function LoadingState() {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Leyendo datos guardados" style={styles.loading}>
      <ActivityIndicator color={colors.accent} size="large" />
    </View>
  );
}

function MessageCard({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <Card style={styles.card}>
      <Ionicons name={icon} size={32} color={colors.textMuted} />
      <AppText variant="section" style={styles.centered}>{title}</AppText>
      {children}
    </Card>
  );
}

/** No local copy yet. Allows downloading the tournament snapshot directly. */
export function NotDownloadedState({
  onDownload,
  downloading = false,
  error,
}: {
  onDownload?: () => void;
  downloading?: boolean;
  error?: string | null;
} = {}) {
  return (
    <MessageCard icon="cloud-download-outline" title="Aún no hay datos guardados">
      <AppText variant="muted" style={styles.centered}>
        Este torneo todavía no se descargó al teléfono. Descárgalo para consultarlo sin conexión.
      </AppText>
      {error ? (
        <AppText variant="muted" style={[styles.centered, styles.error]}>
          {error}
        </AppText>
      ) : null}
      {onDownload ? (
        <PrimaryButton
          label={downloading ? 'Descargando…' : 'Descargar torneo'}
          icon="download-outline"
          disabled={downloading}
          onPress={onDownload}
        />
      ) : null}
    </MessageCard>
  );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <MessageCard icon="file-tray-outline" title={title}>
      <AppText variant="muted" style={styles.centered}>{detail}</AppText>
    </MessageCard>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <View accessibilityRole="alert">
      <MessageCard icon="alert-circle-outline" title="No se pudieron leer los datos">
        <AppText variant="muted" style={styles.centered}>
          Ocurrió un problema al leer la copia guardada en el teléfono. Tus datos no se modificaron.
        </AppText>
        <PrimaryButton label="Reintentar" icon="refresh-outline" onPress={onRetry} />
      </MessageCard>
    </View>
  );
}

/** Renders loading, error and stale-account states; `children` only gets a successful read. */
export function ReadBoundary<T>({
  read,
  reload,
  children,
}: {
  read: { state: LocalReadState<T> };
  reload: () => void;
  children: (value: T) => ReactNode;
}) {
  const { state } = read;
  if (state.kind === 'loading') return <LoadingState />;
  if (state.kind === 'error') return <ErrorState onRetry={reload} />;
  if (state.kind === 'stale') {
    // The account changed or signed out: the result is discarded and nothing from it is shown.
    return (
      <MessageCard icon="lock-closed-outline" title="La sesión cambió">
        <AppText variant="muted" style={styles.centered}>
          Vuelve a abrir esta pantalla desde el inicio para ver los datos de tu cuenta.
        </AppText>
      </MessageCard>
    );
  }
  return <>{children(state.value)}</>;
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 48, alignItems: 'center' },
  card: { alignItems: 'center', gap: 12 },
  centered: { textAlign: 'center' },
  error: { color: colors.warningText },
});
