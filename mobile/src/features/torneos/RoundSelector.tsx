import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import { colors, minTouchSize, radii, spacing } from '@/theme';

type StepProps = {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  target: number | null;
  onSelect: (round: number) => void;
};

function StepButton({ icon, label, target, onSelect }: StepProps) {
  const disabled = target === null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (target !== null) onSelect(target);
      }}
      style={({ pressed }) => [styles.step, disabled && styles.stepDisabled, pressed && styles.pressed]}>
      <Ionicons name={icon} size={24} color={disabled ? colors.textMuted : colors.accent} />
    </Pressable>
  );
}

/** Compact "previous / Jornada N de M / next" control. Round numbers come from the data and may have gaps. */
export function RoundSelector({
  current,
  previous,
  next,
  last,
  onSelect,
}: {
  current: number;
  previous: number | null;
  next: number | null;
  last: number | null;
  onSelect: (round: number) => void;
}) {
  return (
    <View style={styles.row}>
      <StepButton icon="chevron-back" label="Jornada anterior" target={previous} onSelect={onSelect} />
      <AppText
        variant="section"
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={styles.label}>
        {last === null ? `Jornada ${current}` : `Jornada ${current} de ${last}`}
      </AppText>
      <StepButton icon="chevron-forward" label="Jornada siguiente" target={next} onSelect={onSelect} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { flex: 1, textAlign: 'center' },
  step: {
    width: minTouchSize,
    height: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  stepDisabled: { borderColor: colors.border, opacity: 0.5 },
  pressed: { opacity: 0.6 },
});
