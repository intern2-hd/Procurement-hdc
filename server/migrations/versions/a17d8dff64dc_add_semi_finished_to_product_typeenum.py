"""add semi_finished to product typeenum

Revision ID: a17d8dff64dc
Revises: d50549d7b390
Create Date: 2025-10-13 20:08:53.505722

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "a17d8dff64dc"
down_revision = "d50549d7b390"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE typeenum ADD VALUE 'semi_finished'")
    pass


def downgrade():
    pass
