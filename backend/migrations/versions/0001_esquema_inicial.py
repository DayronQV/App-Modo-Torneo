"""Crear usuarios, sesiones y estructura de torneos."""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE usuarios (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            correo text NOT NULL UNIQUE,
            nombre text NOT NULL,
            contrasena_hash text NOT NULL,
            rol text NOT NULL,
            CONSTRAINT usuarios_correo_normalizado CHECK (
                correo = lower(btrim(correo)) AND correo <> ''
            ),
            CONSTRAINT usuarios_nombre_valido CHECK (btrim(nombre) <> ''),
            CONSTRAINT usuarios_hash_valido CHECK (btrim(contrasena_hash) <> ''),
            CONSTRAINT usuarios_rol_valido CHECK (rol IN ('participante', 'organizador'))
        )
    """)
    op.execute("""
        CREATE TABLE sesiones (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            token_hash text NOT NULL UNIQUE,
            creada_en timestamptz NOT NULL DEFAULT now(),
            expira_en timestamptz NOT NULL,
            revocada_en timestamptz,
            CONSTRAINT sesiones_hash_valido CHECK (token_hash ~ '^[0-9a-f]{64}$'),
            CONSTRAINT sesiones_vencimiento_valido CHECK (expira_en > creada_en),
            CONSTRAINT sesiones_revocacion_valida CHECK (
                revocada_en IS NULL OR revocada_en >= creada_en
            )
        )
    """)
    op.execute("CREATE INDEX sesiones_usuario_idx ON sesiones (usuario_id)")
    op.execute("""
        CREATE TABLE torneos (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            nombre text NOT NULL,
            zona_horaria text NOT NULL DEFAULT 'America/Guayaquil',
            revision integer NOT NULL DEFAULT 1,
            CONSTRAINT torneos_nombre_valido CHECK (btrim(nombre) <> ''),
            CONSTRAINT torneos_zona_valida CHECK (zona_horaria = 'America/Guayaquil'),
            CONSTRAINT torneos_revision_valida CHECK (revision >= 1)
        )
    """)
    op.execute("""
        CREATE TABLE torneo_miembros (
            torneo_id uuid NOT NULL REFERENCES torneos(id),
            usuario_id uuid NOT NULL REFERENCES usuarios(id),
            PRIMARY KEY (torneo_id, usuario_id)
        )
    """)
    op.execute("CREATE INDEX torneo_miembros_usuario_idx ON torneo_miembros (usuario_id)")
    op.execute("""
        CREATE TABLE equipos (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            torneo_id uuid NOT NULL REFERENCES torneos(id),
            nombre text NOT NULL,
            codigo text NOT NULL,
            CONSTRAINT equipos_nombre_valido CHECK (btrim(nombre) <> ''),
            CONSTRAINT equipos_codigo_valido CHECK (codigo ~ '^[A-Z0-9]+$'),
            CONSTRAINT equipos_codigo_unico UNIQUE (torneo_id, codigo),
            CONSTRAINT equipos_torneo_id_unico UNIQUE (torneo_id, id)
        )
    """)
    op.execute("""
        CREATE TABLE jornadas (
            torneo_id uuid NOT NULL REFERENCES torneos(id),
            numero integer NOT NULL,
            PRIMARY KEY (torneo_id, numero),
            CONSTRAINT jornadas_numero_valido CHECK (numero >= 1)
        )
    """)
    op.execute("""
        CREATE TABLE partidos (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            torneo_id uuid NOT NULL,
            jornada integer NOT NULL,
            equipo_local_id uuid NOT NULL,
            equipo_visitante_id uuid NOT NULL,
            inicio_en timestamptz NOT NULL,
            actualizado_en timestamptz NOT NULL DEFAULT now(),
            estado text NOT NULL DEFAULT 'programado',
            goles_local integer,
            goles_visitante integer,
            version integer NOT NULL DEFAULT 1,
            CONSTRAINT partidos_jornada_fk FOREIGN KEY (torneo_id, jornada)
                REFERENCES jornadas (torneo_id, numero),
            CONSTRAINT partidos_local_fk FOREIGN KEY (torneo_id, equipo_local_id)
                REFERENCES equipos (torneo_id, id),
            CONSTRAINT partidos_visitante_fk FOREIGN KEY (torneo_id, equipo_visitante_id)
                REFERENCES equipos (torneo_id, id),
            CONSTRAINT partidos_equipos_distintos CHECK (equipo_local_id <> equipo_visitante_id),
            CONSTRAINT partidos_version_valida CHECK (version >= 1),
            CONSTRAINT partidos_estado_marcador_valido CHECK (
                (estado = 'programado' AND goles_local IS NULL AND goles_visitante IS NULL)
                OR
                (estado = 'finalizado'
                 AND goles_local IS NOT NULL AND goles_visitante IS NOT NULL
                 AND goles_local BETWEEN 0 AND 99 AND goles_visitante BETWEEN 0 AND 99)
            )
        )
    """)
    op.execute("CREATE INDEX partidos_calendario_idx ON partidos (torneo_id, jornada, inicio_en, id)")
    op.execute("CREATE INDEX partidos_local_idx ON partidos (torneo_id, equipo_local_id)")
    op.execute("CREATE INDEX partidos_visitante_idx ON partidos (torneo_id, equipo_visitante_id)")


def downgrade() -> None:
    for table in ("partidos", "jornadas", "equipos", "torneo_miembros", "torneos", "sesiones", "usuarios"):
        op.drop_table(table)
