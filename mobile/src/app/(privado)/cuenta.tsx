import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppHeader, AppText, Card, PrimaryButton, Screen, SectionTitle } from '@/components';
import { IS_ORGANIZER_PLACEHOLDER } from '@/config/placeholders';
import { ConnectionCheck } from '@/features/diagnostics/ConnectionCheck';
import { colors } from '@/theme';

export default function Cuenta() {
  const router = useRouter();

  return (
    <Screen>
      <AppHeader title="Cuenta" />

      <Card style={styles.profile}>
        <AppText variant="section">Organizador de prueba</AppText>
        <AppText variant="muted">correo@ejemplo.com</AppText>
        <View style={styles.role}>
          <AppText style={styles.roleText}>{IS_ORGANIZER_PLACEHOLDER ? 'Organizador' : 'Participante'}</AppText>
        </View>
      </Card>

      {/* Real sign-out arrives with issue #8. */}
      <PrimaryButton label="Cerrar sesión" icon="log-out-outline" onPress={() => router.replace('/iniciar-sesion')} />

      <SectionTitle>Diagnóstico</SectionTitle>
      <ConnectionCheck />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { gap: 6 },
  role: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: colors.accent },
  roleText: { color: colors.accent, fontSize: 14 },
});
