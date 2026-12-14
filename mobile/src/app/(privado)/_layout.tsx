import { Redirect, Stack, usePathname } from 'expo-router';
import { View } from 'react-native';

import { TabBar } from '@/components';
import { SessionLoading, useSession } from '@/features/auth';
import { TournamentSyncProvider } from '@/features/torneos';
import { colors } from '@/theme';

// Private screen group: without a session every route goes back to login.
// The stack is keyed by account, so switching users remounts it and drops the previous navigation state.
export default function PrivateLayout() {
  const { session, loading } = useSession();
  const pathname = usePathname();
  if (loading) return <SessionLoading />;
  if (!session) return <Redirect href="/iniciar-sesion" />;
  // Registering a result is a focused task: no bottom bar, as in the mockup.
  const showTabBar = !pathname.endsWith('/resultado');

  return (
    <TournamentSyncProvider>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Stack key={session.user.id} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
        {showTabBar ? <TabBar /> : null}
      </View>
    </TournamentSyncProvider>
  );
}
