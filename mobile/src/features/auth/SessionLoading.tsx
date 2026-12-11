import { ActivityIndicator, View } from 'react-native';

import { colors } from '@/theme';

/** Neutral screen shown while the stored session is restored: no login or private content flashes. */
export function SessionLoading() {
  return (
    <View
      accessibilityLabel="Restaurando la sesión"
      accessibilityRole="progressbar"
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.accent} size="large" />
    </View>
  );
}
