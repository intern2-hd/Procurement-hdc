"""add semi_finished to product typeenum

Revision ID: d50549d7b390
Revises: d7f9bb298c41
Create Date: 2025-10-13 19:54:07.298442

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "d50549d7b390"
down_revision = "d7f9bb298c41"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TYPE typeenum ADD VALUE 'Semi Finished'")
    pass


def downgrade():
    pass
