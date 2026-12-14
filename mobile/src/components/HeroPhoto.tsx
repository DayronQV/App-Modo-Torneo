import { Image, type ImageSourcePropType, StyleSheet, View } from 'react-native';

import { colors, radii } from '@/theme';

/** Decorative photo banner with the same frame as HeroBanner; hidden from screen readers. */
export function HeroPhoto({ source, height = 160 }: { source: ImageSourcePropType; height?: number }) {
  return (
    <View style={[styles.box, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={source} style={styles.image} resizeMode="cover" />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: '#0E1B2E' },
  image: { width: '100%', height: '100%' },
});
