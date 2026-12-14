import {
  accountIdSchema, catalogSchema, snapshotSchema,
  type CachedTournament, type Match, type Round, type SaveSnapshotResult,
  type Standing, type Team, type Tournament,
} from './models.ts';
import { migrate, type LocalDatabase } from './schema.ts';

export class StaleAccountError extends Error {
  constructor() {
    super('La operación pertenece a una sesión que ya no está activa.');
    this.name = 'StaleAccountError';
  }
}

const tournamentColumns = 'id, nombre, zona_horaria, revision';
const matchColumns = `id, torneo_id, jornada, equipo_local_id, equipo_visitante_id,
  inicio_en, actualizado_en, estado, goles_local, goles_visitante, version`;
const standingColumns = 'equipo_id, posicion, pj, pg, pe, pp, gf, gc, dg, puntos';

async function writeCatalogEntry(db: LocalDatabase, account: string, tournament: Tournament) {
  await db.runAsync(
    `INSERT INTO catalogo_torneos (usuario_id, id, nombre, zona_horaria, revision)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (usuario_id, id) DO UPDATE SET
       nombre = excluded.nombre, zona_horaria = excluded.zona_horaria, revision = excluded.revision
     WHERE excluded.revision >= catalogo_torneos.revision`,
    account, tournament.id, tournament.nombre, tournament.zona_horaria, tournament.revision,
  );
}

// Older Android SQLite builds cap a statement at 999 bound variables.
const MAX_BOUND_VARIABLES = 900;

type SqlValue = string | number | null;

/** Inserts rows in order with as few multi-row statements as the variable limit allows. */
async function insertRows(db: LocalDatabase, table: string, columns: string[], rows: SqlValue[][]) {
  const rowsPerStatement = Math.max(1, Math.floor(MAX_BOUND_VARIABLES / columns.length));
  const placeholders = `(${columns.map(() => '?').join(', ')})`;
  for (let start = 0; start < rows.length; start += rowsPerStatement) {
    const batch = rows.slice(start, start + rowsPerStatement);
    await db.runAsync(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${batch.map(() => placeholders).join(', ')}`,
      ...batch.flat(),
    );
  }
}

/**
 * Mantiene una sola conexión privada y serializa todas sus operaciones.
 * Esto permite transacciones con foreign_keys activo y evita intercalar lecturas
 * o escrituras ajenas dentro de withTransactionAsync.
 */
export async function createLocalStorage(db: LocalDatabase) {
  await migrate(db);
  let pending: Promise<unknown> = Promise.resolve();
  let generation = 0;
  let activeAccount: string | null = null;

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
  }

  return {
    openAccount(userId: string) {
      const account = accountIdSchema.parse(userId);
      activeAccount = account;
      const sessionGeneration = ++generation;

      function assertCurrent() {
        if (activeAccount !== account || generation !== sessionGeneration) {
          throw new StaleAccountError();
        }
      }

      function read<T>(operation: () => Promise<T>): Promise<T> {
        return enqueue(async () => {
          assertCurrent();
          const result = await operation();
          assertCurrent();
          return result;
        });
      }

      function write<T>(operation: () => Promise<T>): Promise<T> {
        return enqueue(async () => {
          assertCurrent();
          let result: T;
          await db.withTransactionAsync(async () => {
            result = await operation();
            assertCurrent();
          });
          assertCurrent();
          return result!;
        });
      }

      return {
        /** Recibe el catálogo completo, confirmado por la API para esta cuenta. */
        async saveCatalog(payload: unknown): Promise<void> {
          assertCurrent();
          const catalog = catalogSchema.parse(payload);
          await write(async () => {
            const existing = await db.getAllAsync<{ id: string }>(
              'SELECT id FROM catalogo_torneos WHERE usuario_id = ?', account,
            );
            const retained = new Set(catalog.torneos.map((tournament) => tournament.id));
            for (const tournament of existing) {
              if (!retained.has(tournament.id)) {
                await db.runAsync(
                  'DELETE FROM catalogo_torneos WHERE usuario_id = ? AND id = ?', account, tournament.id,
                );
              }
            }
            for (const tournament of catalog.torneos) {
              await writeCatalogEntry(db, account, tournament);
            }
          });
        },

        async saveSnapshot(payload: unknown): Promise<SaveSnapshotResult> {
          assertCurrent();
          // Zod valida y crea una copia antes de que el payload pueda cambiar.
          const snapshot = snapshotSchema.parse(payload);
          return write(async () => {
            const tournament = snapshot.torneo;
            const previous = await db.getFirstAsync<{ revision: number; generado_en: string }>(
              'SELECT revision, generado_en FROM torneos WHERE usuario_id = ? AND id = ?', account, tournament.id,
            );
            if (previous && tournament.revision < previous.revision) {
              return 'older-revision' as const;
            }
            if (previous && tournament.revision === previous.revision
              && Date.parse(snapshot.generado_en) < Date.parse(previous.generado_en)) {
              return 'older-timestamp' as const;
            }
            await writeCatalogEntry(db, account, tournament);
            await db.runAsync('DELETE FROM torneos WHERE usuario_id = ? AND id = ?', account, tournament.id);
            await db.runAsync(
              `INSERT INTO torneos (usuario_id, id, nombre, zona_horaria, revision, generado_en)
               VALUES (?, ?, ?, ?, ?, ?)`,
              account, tournament.id, tournament.nombre, tournament.zona_horaria,
              tournament.revision, snapshot.generado_en,
            );
            // Every await is a round trip to the native SQLite thread, so rows go in multi-row
            // batches. Parents are written before children (foreign keys are checked per statement).
            await insertRows(db, 'equipos',
              ['usuario_id', 'torneo_id', 'id', 'nombre', 'codigo', 'escudo_url'],
              snapshot.equipos.map((team) => [
                account, tournament.id, team.id, team.nombre, team.codigo, team.escudo_url,
              ]));
            await insertRows(db, 'jornadas', ['usuario_id', 'torneo_id', 'numero'],
              snapshot.jornadas.map((round) => [account, tournament.id, round.numero]));
            await insertRows(db, 'partidos',
              ['usuario_id', 'torneo_id', 'id', 'jornada', 'equipo_local_id', 'equipo_visitante_id',
                'inicio_en', 'actualizado_en', 'estado', 'goles_local', 'goles_visitante', 'version'],
              snapshot.jornadas.flatMap((round) => round.partidos.map((match) => [
                account, tournament.id, match.id, match.jornada, match.equipo_local_id,
                match.equipo_visitante_id, match.inicio_en, match.actualizado_en,
                match.estado, match.goles_local, match.goles_visitante, match.version,
              ])));
            await insertRows(db, 'posiciones',
              ['usuario_id', 'torneo_id', 'equipo_id', 'posicion', 'pj', 'pg', 'pe', 'pp', 'gf', 'gc', 'dg', 'puntos'],
              snapshot.tabla.map((row) => [
                account, tournament.id, row.equipo_id, row.posicion, row.pj, row.pg,
                row.pe, row.pp, row.gf, row.gc, row.dg, row.puntos,
              ]));
            return 'saved' as const;
          });
        },

        listTournaments(): Promise<CachedTournament[]> {
          return read(() => db.getAllAsync<CachedTournament>(
            `SELECT c.id, c.nombre, c.zona_horaria, c.revision, t.generado_en
             FROM catalogo_torneos c LEFT JOIN torneos t ON t.usuario_id = c.usuario_id AND t.id = c.id
             WHERE c.usuario_id = ? ORDER BY c.nombre, c.id`, account,
          ));
        },

        getTournament(tournamentId: string): Promise<(Tournament & { generado_en: string }) | null> {
          return read(() => db.getFirstAsync(
            `SELECT ${tournamentColumns}, generado_en FROM torneos WHERE usuario_id = ? AND id = ?`,
            account, accountIdSchema.parse(tournamentId),
          ));
        },

        getTeams(tournamentId: string): Promise<Team[]> {
          return read(() => db.getAllAsync(
            'SELECT id, nombre, codigo, escudo_url FROM equipos WHERE usuario_id = ? AND torneo_id = ? ORDER BY codigo',
            account, accountIdSchema.parse(tournamentId),
          ));
        },

        getCalendar(tournamentId: string): Promise<Round[]> {
          const id = accountIdSchema.parse(tournamentId);
          return read(async () => {
            const rounds = await db.getAllAsync<{ numero: number }>(
              'SELECT numero FROM jornadas WHERE usuario_id = ? AND torneo_id = ? ORDER BY numero', account, id,
            );
            const matches = await db.getAllAsync<Match>(
              `SELECT ${matchColumns} FROM partidos WHERE usuario_id = ? AND torneo_id = ?
               ORDER BY jornada, julianday(inicio_en), id`, account, id,
            );
            // Matches arrive ordered by round, so one pass groups them without re-filtering per round.
            const byRound = new Map<number, Match[]>();
            for (const match of matches) {
              const group = byRound.get(match.jornada);
              if (group) group.push(match);
              else byRound.set(match.jornada, [match]);
            }
            return rounds.map((round) => ({ numero: round.numero, partidos: byRound.get(round.numero) ?? [] }));
          });
        },

        /** Earliest scheduled match; ties keep the calendar order (round, then id), like findNextMatch. */
        getNextMatch(tournamentId: string): Promise<Match | null> {
          return read(() => db.getFirstAsync(
            `SELECT ${matchColumns} FROM partidos
             WHERE usuario_id = ? AND torneo_id = ? AND estado = 'programado'
             ORDER BY julianday(inicio_en), jornada, id LIMIT 1`,
            account, accountIdSchema.parse(tournamentId),
          ));
        },

        getMatch(tournamentId: string, matchId: string): Promise<Match | null> {
          return read(() => db.getFirstAsync(
            `SELECT ${matchColumns} FROM partidos WHERE usuario_id = ? AND torneo_id = ? AND id = ?`,
            account, accountIdSchema.parse(tournamentId), accountIdSchema.parse(matchId),
          ));
        },

        getStandings(tournamentId: string): Promise<Standing[]> {
          return read(() => db.getAllAsync(
            `SELECT ${standingColumns} FROM posiciones WHERE usuario_id = ? AND torneo_id = ? ORDER BY posicion`,
            account, accountIdSchema.parse(tournamentId),
          ));
        },

        invalidateTournament(tournamentId: string): Promise<void> {
          const id = accountIdSchema.parse(tournamentId);
          return write(async () => {
            await db.runAsync('DELETE FROM catalogo_torneos WHERE usuario_id = ? AND id = ?', account, id);
          });
        },

        /** Invalida inmediatamente el acceso y después elimina todos sus datos. */
        clearAccount(): Promise<void> {
          assertCurrent();
          activeAccount = null;
          generation++;
          return enqueue(async () => {
            await db.withTransactionAsync(async () => {
              await db.runAsync('DELETE FROM catalogo_torneos WHERE usuario_id = ?', account);
            });
          });
        },
      };
    },

    /** Bloquea handles previos sin borrar la copia, por ejemplo al vencer la sesión. */
    deactivateAccount(): void {
      activeAccount = null;
      generation++;
    },
  };
}

export type LocalStorage = Awaited<ReturnType<typeof createLocalStorage>>;
export type AccountRepository = ReturnType<LocalStorage['openAccount']>;
