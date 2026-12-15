import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';

type Props = { children: ReactNode; scroll?: boolean; contentStyle?: StyleProp<ViewStyle> };

/**
 * Dark base screen that respects the status bar and system insets.
 * Scrollable screens also shrink when the keyboard opens (edge-to-edge Android no longer
 * resizes the window) so the focused field and the buttons below it stay reachable.
 */
export function Screen({ children, scroll = true, contentStyle }: Props) {
  const insets = useSafeAreaInsets();
  const padding = { paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl + insets.bottom };

  if (!scroll) {
    return <View style={[styles.root, styles.content, padding, contentStyle]}>{children}</View>;
  }
  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.content, padding, contentStyle]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
});
