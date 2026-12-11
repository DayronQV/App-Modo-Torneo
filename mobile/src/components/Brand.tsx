import { StyleSheet, View } from 'react-native';

import { colors, fonts } from '@/theme';
import { AppText } from './AppText';

export function Brand() {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Modo Torneo">
      <AppText style={styles.marker} importantForAccessibility="no">
        ///
      </AppText>
      <AppText variant="heading">Modo Torneo</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  marker: { color: colors.accent, fontFamily: fonts.displayHeavy, fontSize: 28 },
});
