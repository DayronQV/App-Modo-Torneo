import { useState } from 'react';

import { AppText, Card, PrimaryButton } from '@/components';
import { apiUrl } from '@/config/env';

/** Manual /health check against EXPO_PUBLIC_API_URL (moved from the old App.tsx). */
export function ConnectionCheck() {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('Comprueba la conexión con el servidor.');

  async function checkConnection() {
    if (!apiUrl) {
      setMessage('Configura EXPO_PUBLIC_API_URL en mobile/.env.');
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    setChecking(true);
    setMessage('Comprobando conexión…');

    try {
      const response = await fetch(`${apiUrl}/health`, { signal: controller.signal });
      if (!response.ok) {
        setMessage('La API respondió, pero el servicio no está disponible.');
        return;
      }

      const result = await response.json();
      setMessage(
        result?.status === 'ok'
          ? 'La API y PostgreSQL están disponibles.'
          : 'La API devolvió una respuesta inesperada.',
      );
    } catch {
      setMessage('No se pudo comprobar el servicio. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      clearTimeout(timeout);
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
