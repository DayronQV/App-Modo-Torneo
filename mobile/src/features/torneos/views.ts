import { accountIdSchema } from '../../data/local/models.ts';
import type { Match, Round, Standing, Team } from '../../data/local/models.ts';
import { formatKickoff, lastUpdateLabel } from './dates.ts';
import type { ReadRepository } from './reader.ts';

// Placeholder crest colors: teams have no color in the contract, so one is derived from the team id.
const TEAM_COLORS = ['#B7F63B', '#8FA3C0', '#3B82F6', '#FACC15', '#F97316', '#22D3EE', '#F472B6', '#A78BFA'];
const UNKNOWN_TEAM = 'Equipo por definir';

export const MATCH_STATUS_LABELS = { programado: 'Programado', finalizado: 'Finalizado' } as const;
export type MatchStatus = keyof typeof MATCH_STATUS_LABELS;

export type TeamView = { id: string; name: string; code: string; color: string; crestUrl: string | null };

export function teamColor(teamId: string): string {
  let hash = 0;
  for (const char of teamId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TEAM_COLORS[hash % TEAM_COLORS.length];
}

function toTeamView(id: string, teams: Map<string, Team>): TeamView {
  const team = teams.get(id);
  return { id, name: team?.nombre ?? UNKNOWN_TEAM, code: team?.codigo ?? '', color: teamColor(id),
    crestUrl: team?.escudo_url ?? null };
}

export type MatchView = {
  id: string;
  round: number;
  home: TeamView;
  away: TeamView;
  kickoff: string;
  kickoffWithWeekday: string;
  status: MatchStatus;
  statusLabel: string;
  /** "2 – 1" when finished, otherwise null. */
  scoreLabel: string | null;
  homeGoals: number | null;
  awayGoals: number | null;
  /** Kept for the score registration (issue #14). */
  version: number;
};

export function toMatchView(match: Match, teams: Map<string, Team>): MatchView {
  const finished = match.estado === 'finalizado' && match.goles_local !== null && match.goles_visitante !== null;
  const status: MatchStatus = finished ? 'finalizado' : 'programado';
  return {
    id: match.id,
    round: match.jornada,
    home: toTeamView(match.equipo_local_id, teams),
    away: toTeamView(match.equipo_visitante_id, teams),
    kickoff: formatKickoff(match.inicio_en),
    kickoffWithWeekday: formatKickoff(match.inicio_en, { weekday: true }),
    status,
    statusLabel: MATCH_STATUS_LABELS[status],
    homeGoals: finished ? match.goles_local : null,
    awayGoals: finished ? match.goles_visitante : null,
    scoreLabel: finished ? `${match.goles_local} – ${match.goles_visitante}` : null,
    version: match.version,
  };
}

const teamMap = (teams: Team[]) => new Map(teams.map((team) => [team.id, team]));
const isValidId = (id: string | undefined): id is string => accountIdSchema.safeParse(id).success;

// --- Tournament list and home -------------------------------------------------------------

export type TournamentItem = { id: string; name: string; downloaded: boolean; lastUpdate: string | null };

export type HomeView = {
  tournaments: TournamentItem[];
  featured: { tournament: TournamentItem; next: MatchView | null } | null;
};

/** Earliest scheduled match, or null when none is left. */
export function findNextMatch(rounds: Round[]): Match | null {
  let next: Match | null = null;
  for (const match of rounds.flatMap((round) => round.partidos)) {
    if (match.estado !== 'programado') continue;
    if (!next || Date.parse(match.inicio_en) < Date.parse(next.inicio_en)) next = match;
  }
  return next;
}

async function listItems(repository: ReadRepository) {
  const cached = await repository.listTournaments();
  const items: TournamentItem[] = cached.map((tournament) => ({
    id: tournament.id,
    name: tournament.nombre,
    downloaded: tournament.generado_en !== null,
    lastUpdate: tournament.generado_en === null ? null : lastUpdateLabel(tournament.generado_en),
  }));
  // Most recently updated copy first; the list itself keeps the repository order.
  const stamps = new Map(cached.map((tournament) => [tournament.id, Date.parse(tournament.generado_en ?? '')]));
  const featured = items
    .filter((item) => item.downloaded)
    .sort((a, b) => (stamps.get(b.id) || 0) - (stamps.get(a.id) || 0))[0];
  return { items, featured: featured ?? null };
}

/** Tournament the bottom bar opens when the route has none: the most recently updated copy, else the first. */
export async function loadDefaultTournamentId(repository: ReadRepository): Promise<string | null> {
  const { items, featured } = await listItems(repository);
  return featured?.id ?? items[0]?.id ?? null;
}

export async function loadHome(repository: ReadRepository): Promise<HomeView> {
  const { items, featured } = await listItems(repository);
  if (!featured) return { tournaments: items, featured: null };
  // Only the next match is needed here, so the full calendar is not loaded.
  const [next, teams] = await Promise.all([repository.getNextMatch(featured.id), repository.getTeams(featured.id)]);
  return { tournaments: items, featured: { tournament: featured, next: next ? toMatchView(next, teamMap(teams)) : null } };
}

// --- Calendar -----------------------------------------------------------------------------

export type CalendarView =
  | { state: 'not-downloaded' }
  | {
      state: 'ready';
      tournamentName: string;
      lastUpdate: string;
      rounds: { number: number; matches: MatchView[] }[];
      /** Round to open first (see `defaultRoundNumber`); null when the tournament has no matches. */
      defaultRound: number | null;
      empty: boolean;
    };

/**
 * Round the calendar opens on: the one holding the next scheduled match, else the last round with matches.
 * Round numbers come from the data, so they may not start at 1 or be contiguous. Null when there are no matches.
 */
export function defaultRoundNumber(rounds: Round[]): number | null {
  const withMatches = rounds.filter((round) => round.partidos.length > 0);
  if (withMatches.length === 0) return null;
  const next = findNextMatch(withMatches);
  if (next) {
    const holder = withMatches.find((round) => round.partidos.includes(next));
    if (holder) return holder.numero;
  }
  return Math.max(...withMatches.map((round) => round.numero));
}

/** Keeps the user's selection while it still exists; otherwise falls back to the default round. */
export function resolveSelectedRound(
  available: readonly number[],
  selected: number | null,
  fallback: number | null,
): number | null {
  if (selected !== null && available.includes(selected)) return selected;
  if (fallback !== null && available.includes(fallback)) return fallback;
  return available.length > 0 ? Math.max(...available) : null;
}

export type RoundNavigation = {
  /** Previous and next round numbers, null at either end. */
  previous: number | null;
  next: number | null;
  /** Highest round number, shown as the total in "Jornada N de M". */
  last: number | null;
};

export function roundNavigation(available: readonly number[], current: number | null): RoundNavigation {
  const sorted = [...available].sort((a, b) => a - b);
  const index = current === null ? -1 : sorted.indexOf(current);
  return {
    previous: index > 0 ? sorted[index - 1] : null,
    next: index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : null,
    last: sorted.length > 0 ? sorted[sorted.length - 1] : null,
  };
}

export async function loadCalendar(repository: ReadRepository, tournamentId: string | undefined): Promise<CalendarView> {
  if (!isValidId(tournamentId)) return { state: 'not-downloaded' };
  const tournament = await repository.getTournament(tournamentId);
  if (!tournament) return { state: 'not-downloaded' };
  const [rounds, teams] = await Promise.all([repository.getCalendar(tournamentId), repository.getTeams(tournamentId)]);
  const names = teamMap(teams);
  const withMatches = rounds
    .filter((round) => round.partidos.length > 0)
    .map((round) => ({ number: round.numero, matches: round.partidos.map((match) => toMatchView(match, names)) }));
  return {
    state: 'ready',
    tournamentName: tournament.nombre,
    lastUpdate: lastUpdateLabel(tournament.generado_en),
    rounds: withMatches,
    defaultRound: defaultRoundNumber(rounds),
    empty: withMatches.length === 0,
  };
}

// --- Match detail -------------------------------------------------------------------------

export type MatchDetailView =
  | { state: 'not-downloaded' }
  | { state: 'not-found'; tournamentName: string }
  | { state: 'ready'; tournamentName: string; lastUpdate: string; match: MatchView };

export async function loadMatchDetail(
  repository: ReadRepository,
  tournamentId: string | undefined,
  matchId: string | undefined,
): Promise<MatchDetailView> {
  if (!isValidId(tournamentId)) return { state: 'not-downloaded' };
  const tournament = await repository.getTournament(tournamentId);
  if (!tournament) return { state: 'not-downloaded' };
  const match = isValidId(matchId) ? await repository.getMatch(tournamentId, matchId) : null;
  if (!match) return { state: 'not-found', tournamentName: tournament.nombre };
  const teams = await repository.getTeams(tournamentId);
  return {
    state: 'ready',
    tournamentName: tournament.nombre,
    lastUpdate: lastUpdateLabel(tournament.generado_en),
    match: toMatchView(match, teamMap(teams)),
  };
}

// --- Standings ----------------------------------------------------------------------------

export type StandingRow = {
  position: number;
  team: TeamView;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
};

export type StandingsView =
  | { state: 'not-downloaded' }
  | { state: 'ready'; tournamentName: string; lastUpdate: string; rows: StandingRow[]; empty: boolean };

/** Keeps the order the API returned (`posicion`); nothing is re-sorted here. */
export function toStandingRows(standings: Standing[], teams: Map<string, Team>): StandingRow[] {
  return [...standings]
    .sort((a, b) => a.posicion - b.posicion)
    .map((row) => ({
      position: row.posicion,
      team: toTeamView(row.equipo_id, teams),
      played: row.pj,
      won: row.pg,
      drawn: row.pe,
      lost: row.pp,
      goalsFor: row.gf,
      goalsAgainst: row.gc,
      goalDifference: row.dg,
      points: row.puntos,
    }));
}

export async function loadStandings(repository: ReadRepository, tournamentId: string | undefined): Promise<StandingsView> {
  if (!isValidId(tournamentId)) return { state: 'not-downloaded' };
  const tournament = await repository.getTournament(tournamentId);
  if (!tournament) return { state: 'not-downloaded' };
  const [standings, teams] = await Promise.all([repository.getStandings(tournamentId), repository.getTeams(tournamentId)]);
  const rows = toStandingRows(standings, teamMap(teams));
  return { state: 'ready', tournamentName: tournament.nombre, lastUpdate: lastUpdateLabel(tournament.generado_en), rows, empty: rows.length === 0 };
}
