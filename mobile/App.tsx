import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

export default function App() {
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
    <View style={styles.screen}>
      <StatusBar style="light" />
      <Text accessibilityRole="header" style={styles.title}>
        Modo Torneo
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: checking, busy: checking }}
        disabled={checking}
        onPress={checkConnection}
        style={[styles.button, checking && styles.buttonDisabled]}>
        <Text style={styles.buttonText}>Comprobar conexión</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    padding: 28,
    gap: 20,
    backgroundColor: '#0B1320',
  },
  title: { color: '#F8FAFC', fontSize: 36, fontWeight: '800' },
  message: { color: '#CBD5E1', fontSize: 16, lineHeight: 24 },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#C2F83C',
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#111827', fontSize: 16, fontWeight: '700' },
});
