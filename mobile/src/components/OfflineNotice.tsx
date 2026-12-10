import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '@/theme';
import { AppText } from './AppText';

/** Shown when cached data is displayed without a connection. */
export function OfflineNotice({ lastUpdate }: { lastUpdate: string }) {
  return (
    <View style={styles.box} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={28} color={colors.warningText} />
      <View style={styles.texts}>
        <AppText style={styles.title}>Sin conexión</AppText>
        <AppText style={styles.detail}>Datos guardados · {lastUpdate}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningBackground,
  },
  texts: { flex: 1 },
  title: { color: colors.warningText, fontSize: 18, fontWeight: '600' },
  detail: { color: colors.warningText, fontSize: 14 },
});
