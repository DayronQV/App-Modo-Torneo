import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { Team } from '@/data/placeholder';
import { AppText } from './AppText';

type Props = { team: Team; size?: number };

/** Placeholder crest: a shield tinted with the team color. */
export function TeamBadge({ team, size = 40 }: Props) {
  return (
    <View style={[styles.box, { width: size, height: size }]} accessibilityLabel={`Escudo de ${team.name}`}>
      <Ionicons name="shield-outline" size={size} color={team.color} />
      <AppText style={[styles.initial, { color: team.color, fontSize: size * 0.4 }]}>
        {team.name.charAt(0)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  initial: { position: 'absolute', fontWeight: '800' },
});
