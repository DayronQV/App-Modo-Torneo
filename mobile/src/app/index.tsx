import { Redirect } from 'expo-router';

import { SessionLoading, useSession } from '@/features/auth';

// Entry point: Torneos with a session, login otherwise.
export default function Index() {
  const { session, loading } = useSession();
  if (loading) return <SessionLoading />;
  return <Redirect href={session ? '/torneos' : '/iniciar-sesion'} />;
}
