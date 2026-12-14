import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { crestToShow } from '../features/torneos/crests';
import { AppText } from './AppText';

type Props = { team: { name: string; color: string; crestUrl?: string | null }; size?: number };

/** Team crest: the real one when there is a URL, otherwise (or while loading / on error) a shield tinted with the team color. */
export function TeamBadge({ team, size = 40 }: Props) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const crestUrl = crestToShow(team.crestUrl, failed);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [team.crestUrl]);

  return (
    <View style={[styles.box, { width: size, height: size }]} accessibilityLabel={`Escudo de ${team.name}`}>
      {!(crestUrl && loaded) && (
        <>
          <Ionicons name="shield-outline" size={size} color={team.color} />
          <AppText style={[styles.initial, { color: team.color, fontSize: size * 0.4 }]}>
            {team.name.charAt(0)}
          </AppText>
        </>
      )}
      {crestUrl && (
        <Image
          source={{ uri: crestUrl }}
          style={[styles.crest, { width: size, height: size }, !loaded && styles.hidden]}
          contentFit="contain"
          cachePolicy="disk"
          accessible={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  initial: { position: 'absolute', fontWeight: '800' },
  crest: { position: 'absolute' },
  hidden: { opacity: 0 },
});
