import { StyleSheet } from 'react-native';

import { AppText } from './AppText';

/** Credit required by the football-data.org terms; keep the wording exactly as the provider asks. */
export const DATA_ATTRIBUTION_TEXT = 'Football data provided by the Football-Data.org API';

/** Small, non-interactive credit shown at the bottom of screens that display imported data. */
export function DataAttribution() {
  return (
    <AppText variant="muted" style={styles.text}>
      {DATA_ATTRIBUTION_TEXT}
    </AppText>
  );
}

const styles = StyleSheet.create({
  text: { textAlign: 'center', fontSize: 12 },
});
