import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, fonts, fontSizes } from '@/theme';

type Variant = 'title' | 'heading' | 'section' | 'body' | 'muted' | 'label';

type Props = TextProps & { variant?: Variant };

export function AppText({ variant = 'body', style, ...rest }: Props) {
  return <Text {...rest} style={[styles[variant], style]} />;
}

const display = { color: colors.text, textTransform: 'uppercase' as const };

const styles = StyleSheet.create({
  title: { ...display, fontFamily: fonts.displayHeavy, fontSize: fontSizes.title },
  heading: { ...display, fontFamily: fonts.displayHeavy, fontSize: fontSizes.heading },
  section: { ...display, fontFamily: fonts.display, fontSize: fontSizes.section },
  body: { color: colors.text, fontSize: fontSizes.body },
  muted: { color: colors.textMuted, fontSize: fontSizes.small },
  label: { color: colors.textMuted, fontSize: fontSizes.label },
});
