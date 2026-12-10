import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, minTouchSize } from '@/theme';
import { AppText } from './AppText';
import { Brand } from './Brand';

type Props = {
  title?: string;
  /** Shows a back arrow. Falls back to `backHref` when there is no history. */
  showBack?: boolean;
  backHref?: Href;
};

export function AppHeader({ title, showBack = false, backHref }: Props) {
  const router = useRouter();

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else if (backHref) {
      router.replace(backHref);
    }
  }

  return (
    <View style={styles.wrapper}>
      <Brand />
      {title ? (
        <View style={styles.titleRow}>
          {showBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Volver"
              hitSlop={8}
              onPress={goBack}
              style={styles.back}>
              <Ionicons name="arrow-back" size={26} color={colors.text} />
            </Pressable>
          ) : null}
          <AppText variant="heading" accessibilityRole="header" style={styles.title}>
            {title}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: minTouchSize, height: minTouchSize, justifyContent: 'center' },
  title: { flex: 1 },
});
