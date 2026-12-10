import { Redirect } from 'expo-router';

// The session guard (issue #8) will decide between login and tournaments.
export default function Index() {
  return <Redirect href="/iniciar-sesion" />;
}
