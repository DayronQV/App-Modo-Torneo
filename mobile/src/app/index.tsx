import { Redirect } from 'expo-router';

import { useSession } from '@/features/auth';

// Entry point: Torneos with a session, login otherwise.
export default function Index() {
  const { session } = useSession();
  return <Redirect href={session ? '/torneos' : '/iniciar-sesion'} />;
}
