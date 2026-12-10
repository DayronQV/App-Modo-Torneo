import { StyleSheet, View } from 'react-native';

import { colors, fonts } from '@/theme';
import { AppText } from './AppText';

/** Title preceded by the lime slash marker used across the mockups. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <View style={styles.row} accessibilityRole="header">
      <AppText style={styles.slash} importantForAccessibility="no">
        /
      </AppText>
      <AppText variant="section">{children}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slash: { color: colors.accent, fontFamily: fonts.displayHeavy, fontSize: 28 },
});
