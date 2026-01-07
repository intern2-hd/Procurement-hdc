"""merge multiple heads

Revision ID: 10a7c246300b
Revises: 42d9fb742b97, a8567aa3cca0
Create Date: 2026-01-07 17:12:48.121539

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "10a7c246300b"
down_revision = ("42d9fb742b97", "a8567aa3cca0")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
