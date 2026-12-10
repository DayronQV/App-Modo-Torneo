import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radii } from '@/theme';

/** Stadium-at-night stand-in drawn with views (no image files in the repo). */
export function HeroBanner({ height = 160, children }: { height?: number; children?: ReactNode }) {
  return (
    <View style={[styles.box, { height }]} accessibilityElementsHidden>
      <View style={styles.sky} />
      <View style={styles.grass} />
      <View style={styles.line} />
      <View style={[styles.light, { left: '22%' }]} />
      <View style={[styles.light, { right: '16%' }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border },
  sky: { ...StyleSheet.absoluteFillObject, backgroundColor: '#0E1B2E' },
  grass: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%', backgroundColor: '#1D5A2B' },
  line: { position: 'absolute', left: 0, right: 0, bottom: '22%', height: 2, backgroundColor: '#E2E8F0', opacity: 0.7 },
  light: { position: 'absolute', top: '12%', width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF' },
});
