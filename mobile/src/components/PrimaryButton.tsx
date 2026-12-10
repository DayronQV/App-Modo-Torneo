import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { colors, minTouchSize, radii, fonts } from '@/theme';
import { AppText } from './AppText';

type Props = {
  label: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Ionicons>['name'];
  disabled?: boolean;
};

export function PrimaryButton({ label, onPress, icon, disabled = false }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}>
      {icon ? <Ionicons name={icon} size={22} color={colors.onAccent} /> : null}
      <AppText style={styles.label}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: minTouchSize + 8,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
  },
  dimmed: { opacity: 0.6 },
  label: {
    color: colors.onAccent,
    fontFamily: fonts.displayHeavy,
    fontSize: 22,
    textTransform: 'uppercase',
  },
});
