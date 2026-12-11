import { useState } from 'react';

import { AppText, Card, PrimaryButton } from '@/components';
import { api, describeApiError } from '@/data/remote';

/** Manual /health check through the shared API client. */
export function ConnectionCheck() {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('Comprueba la conexión con el servidor.');

  async function checkConnection() {
    setChecking(true);
    setMessage('Comprobando conexión…');
    try {
      await api.health();
      setMessage('La API y PostgreSQL están disponibles.');
    } catch (error) {
      setMessage(describeApiError(error));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card style={{ gap: 12 }}>
      <AppText accessibilityLiveRegion="polite" variant="label">
        {message}
      </AppText>
      <PrimaryButton label="Comprobar conexión" icon="pulse-outline" disabled={checking} onPress={checkConnection} />
    </Card>
  );
}
