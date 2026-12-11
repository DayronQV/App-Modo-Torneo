import { Stack, usePathname } from 'expo-router';
import { View } from 'react-native';

import { TabBar } from '@/components';
import { colors } from '@/theme';

// Private screen group: the session guard (issue #8) will be added here.
export default function PrivateLayout() {
  const pathname = usePathname();
  // Registering a result is a focused task: no bottom bar, as in the mockup.
  const showTabBar = !pathname.endsWith('/resultado');

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
      {showTabBar ? <TabBar /> : null}
    </View>
  );
}
