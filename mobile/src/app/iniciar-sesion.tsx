import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText, Brand, HeroBanner, PrimaryButton, Screen, SectionTitle } from '@/components';
import { colors, minTouchSize, radii, spacing } from '@/theme';

export default function IniciarSesion() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);

  return (
    <Screen>
      <Brand />
      <HeroBanner height={190} />
      <SectionTitle>Iniciar sesión</SectionTitle>

      <View style={styles.field}>
        <AppText variant="label">Correo electrónico</AppText>
        <TextInput
          accessibilityLabel="Correo electrónico"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="correo@ejemplo.com"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <AppText variant="label">Contraseña</AppText>
        <View style={styles.passwordRow}>
          <TextInput
            accessibilityLabel="Contraseña"
            autoCapitalize="none"
            secureTextEntry={!showPassword}
            style={[styles.input, styles.passwordInput]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            onPress={() => setShowPassword((v) => !v)}
            style={styles.eye}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={26} color={colors.text} />
          </Pressable>
        </View>
      </View>

      {/* Real authentication arrives with issue #8. */}
      <PrimaryButton label="Entrar" onPress={() => router.replace('/torneos')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  input: {
    minHeight: minTouchSize + 8,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    color: colors.text,
    fontSize: 17,
  },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 56 },
  eye: { position: 'absolute', right: 0, width: minTouchSize + 8, height: minTouchSize + 8, alignItems: 'center', justifyContent: 'center' },
});
