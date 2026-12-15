import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { AppText, Brand, HeroPhoto, PrimaryButton, Screen, SectionTitle } from '@/components';
import { SessionLoading, useSession } from '@/features/auth';
import { hasErrors, loginErrorToForm, validateLogin, type LoginFormErrors } from '@/features/auth/loginForm';
import { useKeyboardVisible } from '@/components/useKeyboardVisible';
import { colors, minTouchSize, radii, spacing } from '@/theme';

export default function IniciarSesion() {
  const { session, loading: restoring, signIn } = useSession();
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // Synchronous guard: state updates lag, so a quick double tap could send two requests.
  const submitting = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const keyboardVisible = useKeyboardVisible();
  const { height } = useWindowDimensions();
  const photoHeight = keyboardVisible ? 80 : Math.round(Math.min(260, Math.max(170, height * 0.27)));
  const [errors, setErrors] = useState<LoginFormErrors>({ fields: {} });

  if (restoring) return <SessionLoading />;

  // Already signed in: go straight to Torneos (also runs right after a successful login).
  if (session) return <Redirect href="/torneos" />;

  async function submit() {
    if (submitting.current) return;
    const local = validateLogin({ correo, contrasena });
    setErrors(local);
    if (hasErrors(local)) return;
    submitting.current = true;
    setLoading(true);
    try {
      await signIn({ correo, contrasena });
    } catch (error) {
      setErrors(loginErrorToForm(error));
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <Screen contentStyle={[styles.content, keyboardVisible && styles.typingContent]}>
      <Brand />
      <HeroPhoto source={require('../../assets/login-estadio.webp')} height={photoHeight} />
      <SectionTitle>Iniciar sesión</SectionTitle>

      {errors.general ? (
        <View style={styles.banner} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={24} color={colors.errorText} />
          <AppText style={styles.bannerText}>{errors.general}</AppText>
        </View>
      ) : null}

      <View style={styles.field}>
        <AppText variant="label">Correo electrónico</AppText>
        <TextInput
          accessibilityLabel="Correo electrónico"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          editable={!loading}
          keyboardType="email-address"
          onChangeText={setCorreo}
          onSubmitEditing={() => passwordInput.current?.focus()}
          returnKeyType="next"
          submitBehavior="submit"
          placeholder="correo@ejemplo.com"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, errors.fields.correo && styles.inputError]}
          value={correo}
        />
        {errors.fields.correo ? <AppText style={styles.fieldError}>{errors.fields.correo}</AppText> : null}
      </View>

      <View style={styles.field}>
        <AppText variant="label">Contraseña</AppText>
        <View style={styles.passwordRow}>
          <TextInput
            accessibilityLabel="Contraseña"
            autoCapitalize="none"
            autoComplete="current-password"
            editable={!loading}
            onChangeText={setContrasena}
            onSubmitEditing={submit}
            ref={passwordInput}
            returnKeyType="go"
            secureTextEntry={!showPassword}
            style={[styles.input, styles.passwordInput, errors.fields.contrasena && styles.inputError]}
            value={contrasena}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            onPress={() => setShowPassword((v) => !v)}
            style={styles.eye}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={26} color={colors.text} />
          </Pressable>
        </View>
        {errors.fields.contrasena ? <AppText style={styles.fieldError}>{errors.fields.contrasena}</AppText> : null}
      </View>

      <PrimaryButton label={loading ? 'Entrando…' : 'Entrar'} disabled={loading} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: spacing.xl,
  },
  typingContent: { justifyContent: 'flex-start', gap: spacing.md, paddingBottom: spacing.md },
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
  inputError: { borderColor: colors.errorBorder },
  fieldError: { color: colors.errorText, fontSize: 14 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.errorBorder,
    backgroundColor: colors.surface,
  },
  bannerText: { flex: 1, color: colors.errorText, fontSize: 16 },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 56 },
  eye: { position: 'absolute', right: 0, width: minTouchSize + 8, height: minTouchSize + 8, alignItems: 'center', justifyContent: 'center' },
});
