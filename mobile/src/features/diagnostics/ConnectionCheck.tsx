import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Card, PrimaryButton } from '@/components';
import { api } from '@/data/remote';
import { colors } from '@/theme';
import { useConnectivity } from './ConnectivityProvider';

/** Manual /health check through the shared API client with connectivity differentiation. */
export function ConnectionCheck() {
  const { state, reportSuccess, reportFailure, refreshNetworkState } = useConnectivity();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('Comprueba la conexión con el servidor.');

  const networkLabel =
    state.deviceOnline === true
      ? 'Red del dispositivo: Con Internet'
      : state.deviceOnline === false
        ? 'Red del dispositivo: Sin Internet'
        : 'Red del dispositivo: Sin comprobar';

  const serviceLabel =
    state.serviceState === 'ok'
      ? 'Estado de la API: Disponible'
      : state.serviceState === 'no-internet'
        ? 'Estado de la API: Sin Internet'
        : state.serviceState === 'server-unavailable'
          ? 'Estado de la API: Servidor no disponible'
          : state.serviceState === 'invalid-response'
            ? 'Estado de la API: Respuesta inesperada'
            : 'Estado de la API: Pendiente de comprobar';

  async function checkConnection() {
    setChecking(true);
    setMessage('Comprobando conexión…');
    const started = Date.now();
    try {
      await refreshNetworkState();
      await api.health();
      reportSuccess('health-check', Date.now() - started);
      setMessage('La API y PostgreSQL están disponibles.');
    } catch (error) {
      const classified = await reportFailure('health-check', error, Date.now() - started);
      setMessage(`${classified.title}: ${classified.message}`);
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.statusGroup}>
        <AppText variant="muted" style={styles.statusLine}>{networkLabel}</AppText>
        <AppText variant="muted" style={styles.statusLine}>{serviceLabel}</AppText>
      </View>
      <AppText accessibilityLiveRegion="polite" variant="label" style={styles.message}>
        {message}
      </AppText>
      <PrimaryButton
        label={checking ? 'Comprobando…' : 'Comprobar conexión'}
        icon="pulse-outline"
        disabled={checking}
        onPress={() => void checkConnection()}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  statusGroup: { gap: 4, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8 },
  statusLine: { fontSize: 14 },
  message: { lineHeight: 20 },
});
