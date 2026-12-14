import type { ReactNode } from 'react';
import { Image, type ImageSourcePropType, StyleSheet, View } from 'react-native';

import { colors, radii } from '@/theme';

/** Decorative photo banner with a rounded frame, optional overlay children; hidden from screen readers. */
export function HeroPhoto({
  source,
  height = 160,
  children,
}: {
  source: ImageSourcePropType;
  height?: number;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.box, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={source} style={styles.image} resizeMode="cover" />
      {children ? (
        <>
          {/* Bottom-weighted scrim: stacked layers darken the lower part where the text sits, the ball stays visible. */}
          <View style={styles.shade} pointerEvents="none" />
          <View style={[styles.layer, { height: '70%', backgroundColor: 'rgba(6, 10, 18, 0.25)' }]} pointerEvents="none" />
          <View style={[styles.layer, { height: '45%', backgroundColor: 'rgba(6, 10, 18, 0.3)' }]} pointerEvents="none" />
        </>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: '#0E1B2E' },
  image: { width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8, 14, 24, 0.12)' },
  layer: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
