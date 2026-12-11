import { Redirect, Stack, usePathname } from 'expo-router';
import { View } from 'react-native';

import { TabBar } from '@/components';
import { useSession } from '@/features/auth';
import { colors } from '@/theme';

// Private screen group: without a session every route goes back to login.
export default function PrivateLayout() {
  const { session } = useSession();
  const pathname = usePathname();
  if (!session) return <Redirect href="/iniciar-sesion" />;
  // Registering a result is a focused task: no bottom bar, as in the mockup.
  const showTabBar = !pathname.endsWith('/resultado');

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
      {showTabBar ? <TabBar /> : null}
    </View>
  );
}
