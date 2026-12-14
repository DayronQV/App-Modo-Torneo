import type { SQLiteDatabase } from 'expo-sqlite';

export type LocalDatabase = Pick<SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'withTransactionAsync'>;

const INITIAL_SCHEMA = `
CREATE TABLE catalogo_torneos (
  usuario_id TEXT NOT NULL,
  id TEXT NOT NULL,
  nombre TEXT NOT NULL,
  zona_horaria TEXT NOT NULL CHECK (zona_horaria = 'America/Guayaquil'),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  PRIMARY KEY (usuario_id, id)
);
CREATE TABLE torneos (
  usuario_id TEXT NOT NULL,
  id TEXT NOT NULL,
  nombre TEXT NOT NULL,
  zona_horaria TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  generado_en TEXT NOT NULL,
  PRIMARY KEY (usuario_id, id),
  FOREIGN KEY (usuario_id, id) REFERENCES catalogo_torneos(usuario_id, id) ON DELETE CASCADE
);
CREATE TABLE equipos (
  usuario_id TEXT NOT NULL,
  torneo_id TEXT NOT NULL,
  id TEXT NOT NULL,
  nombre TEXT NOT NULL,
  codigo TEXT NOT NULL,
  PRIMARY KEY (usuario_id, torneo_id, id),
  UNIQUE (usuario_id, torneo_id, codigo),
  FOREIGN KEY (usuario_id, torneo_id) REFERENCES torneos(usuario_id, id) ON DELETE CASCADE
);
CREATE TABLE jornadas (
  usuario_id TEXT NOT NULL,
  torneo_id TEXT NOT NULL,
  numero INTEGER NOT NULL CHECK (numero >= 1),
  PRIMARY KEY (usuario_id, torneo_id, numero),
  FOREIGN KEY (usuario_id, torneo_id) REFERENCES torneos(usuario_id, id) ON DELETE CASCADE
);
CREATE TABLE partidos (
  usuario_id TEXT NOT NULL,
  torneo_id TEXT NOT NULL,
  id TEXT NOT NULL,
  jornada INTEGER NOT NULL,
  equipo_local_id TEXT NOT NULL,
  equipo_visitante_id TEXT NOT NULL,
  inicio_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL,
  estado TEXT NOT NULL,
  goles_local INTEGER,
  goles_visitante INTEGER,
  version INTEGER NOT NULL CHECK (version >= 1),
  PRIMARY KEY (usuario_id, torneo_id, id),
  FOREIGN KEY (usuario_id, torneo_id, jornada) REFERENCES jornadas(usuario_id, torneo_id, numero) ON DELETE CASCADE,
  FOREIGN KEY (usuario_id, torneo_id, equipo_local_id) REFERENCES equipos(usuario_id, torneo_id, id),
  FOREIGN KEY (usuario_id, torneo_id, equipo_visitante_id) REFERENCES equipos(usuario_id, torneo_id, id),
  CHECK (equipo_local_id <> equipo_visitante_id),
  CHECK ((estado = 'programado' AND goles_local IS NULL AND goles_visitante IS NULL)
    OR (estado = 'finalizado' AND goles_local IS NOT NULL AND goles_visitante IS NOT NULL
      AND goles_local BETWEEN 0 AND 99 AND goles_visitante BETWEEN 0 AND 99))
);
CREATE INDEX partidos_calendario_idx ON partidos(usuario_id, torneo_id, jornada, inicio_en, id);
CREATE TABLE posiciones (
  usuario_id TEXT NOT NULL,
  torneo_id TEXT NOT NULL,
  equipo_id TEXT NOT NULL,
  posicion INTEGER NOT NULL CHECK (posicion >= 1),
  pj INTEGER NOT NULL CHECK (pj >= 0),
  pg INTEGER NOT NULL CHECK (pg >= 0),
  pe INTEGER NOT NULL CHECK (pe >= 0),
  pp INTEGER NOT NULL CHECK (pp >= 0),
  gf INTEGER NOT NULL CHECK (gf >= 0),
  gc INTEGER NOT NULL CHECK (gc >= 0),
  dg INTEGER NOT NULL,
  puntos INTEGER NOT NULL CHECK (puntos >= 0),
  PRIMARY KEY (usuario_id, torneo_id, equipo_id),
  UNIQUE (usuario_id, torneo_id, posicion),
  FOREIGN KEY (usuario_id, torneo_id, equipo_id) REFERENCES equipos(usuario_id, torneo_id, id) ON DELETE CASCADE
);
PRAGMA user_version = 1;
`;

// Version 2 adds the optional team crest URL. Existing rows keep their data and get NULL.
const CREST_MIGRATION = `
ALTER TABLE equipos ADD COLUMN escudo_url TEXT;
PRAGMA user_version = 2;
`;

const LATEST_VERSION = 2;

export async function migrate(db: LocalDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  await db.withTransactionAsync(async () => {
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!version || version.user_version > LATEST_VERSION) {
      throw new Error('La versión de la base local requiere una app más reciente.');
    }
    if (version.user_version === 0) {
      await db.execAsync(INITIAL_SCHEMA);
    }
    if (version.user_version < 2) {
      await db.execAsync(CREST_MIGRATION);
    }
  });
}
