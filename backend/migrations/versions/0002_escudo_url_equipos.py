"""Agregar escudo_url a equipos."""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE equipos ADD COLUMN escudo_url text")
    op.execute("""
        ALTER TABLE equipos ADD CONSTRAINT equipos_escudo_url_valido
        CHECK (escudo_url IS NULL OR (escudo_url ~ '^https://' AND length(escudo_url) <= 300))
    """)


def downgrade() -> None:
    op.execute("ALTER TABLE equipos DROP CONSTRAINT equipos_escudo_url_valido")
    op.execute("ALTER TABLE equipos DROP COLUMN escudo_url")
