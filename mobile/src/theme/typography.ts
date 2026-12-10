import {
  BarlowCondensed_600SemiBold_Italic,
  BarlowCondensed_700Bold_Italic,
  BarlowCondensed_800ExtraBold_Italic,
} from '@expo-google-fonts/barlow-condensed';

/** Fonts loaded once at the root layout (packaged, no private files). */
export const fontAssets = {
  BarlowCondensed_600SemiBold_Italic,
  BarlowCondensed_700Bold_Italic,
  BarlowCondensed_800ExtraBold_Italic,
};

export const fonts = {
  displayMedium: 'BarlowCondensed_600SemiBold_Italic',
  display: 'BarlowCondensed_700Bold_Italic',
  displayHeavy: 'BarlowCondensed_800ExtraBold_Italic',
} as const;

export const fontSizes = {
  body: 16,
  small: 14,
  label: 15,
  title: 32,
  heading: 26,
  section: 22,
  score: 56,
} as const;
