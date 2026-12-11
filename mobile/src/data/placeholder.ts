export type Team = { id: string; name: string; color: string };

export type PlaceholderMatch = {
  id: string;
  round: number;
  home: Team;
  away: Team;
  /** Score as "home-away" when finished, otherwise null. */
  score: [number, number] | null;
  kickoff: string;
};

export const teams = {
  halcones: { id: 'halcones', name: 'Halcones', color: '#B7F63B' },
  lobos: { id: 'lobos', name: 'Lobos', color: '#8FA3C0' },
  titanes: { id: 'titanes', name: 'Titanes', color: '#3B82F6' },
  rayo: { id: 'rayo', name: 'Rayo', color: '#FACC15' },
} satisfies Record<string, Team>;

export const placeholderTournament = {
  id: '1',
  name: 'Copa Universitaria',
};

export const placeholderMatches: PlaceholderMatch[] = [
  { id: '1', round: 1, home: teams.halcones, away: teams.lobos, score: [2, 1], kickoff: 'Jue 10 dic · 16:00' },
  { id: '2', round: 1, home: teams.titanes, away: teams.rayo, score: null, kickoff: '18:00' },
  { id: '3', round: 2, home: teams.lobos, away: teams.titanes, score: null, kickoff: 'Jue 17 dic · 16:00' },
];

export const placeholderStandings = [
  { team: teams.halcones, played: 1, points: 3 },
  { team: teams.titanes, played: 0, points: 0 },
  { team: teams.rayo, played: 0, points: 0 },
  { team: teams.lobos, played: 1, points: 0 },
];

export const placeholderLastUpdate = '10 dic, 15:40';

export function findMatch(partidoId: string): PlaceholderMatch {
  return placeholderMatches.find((m) => m.id === partidoId) ?? placeholderMatches[0];
}
