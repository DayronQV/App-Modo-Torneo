import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, PrimaryButton, Screen, SectionTitle } from '@/components';
import { roleLabel, useSession } from '@/features/auth';
import { ConnectionCheck, DiagnosticLogPanel } from '@/features/diagnostics';
import { colors } from '@/theme';

export default function Cuenta() {
  const { session, signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      // Clears the local session even if the server cannot be reached.
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen>
      <AppHeader title="Cuenta" />

      {session ? (
        <Card style={styles.profile}>
          <AppText variant="section">{session.user.nombre}</AppText>
          <AppText variant="muted">{session.user.correo}</AppText>
          <View style={styles.role}>
            <AppText style={styles.roleText}>{roleLabel(session.user.rol)}</AppText>
          </View>
        </Card>
      ) : null}

      <PrimaryButton
        label={signingOut ? 'Cerrando…' : 'Cerrar sesión'}
        icon="log-out-outline"
        disabled={signingOut}
        onPress={handleSignOut}
      />

      <SectionTitle>Diagnóstico</SectionTitle>
      <ConnectionCheck />
      <DiagnosticLogPanel />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { gap: 6 },
  role: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: colors.accent },
  roleText: { color: colors.accent, fontSize: 14 },
});
