"""merging multiple heads

Revision ID: 74ce9a557606
Revises: 5881e801dd1b, c4f8a1d9e032
Create Date: 2026-09-03 11:03:38.465090

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '74ce9a557606'
down_revision = ('5881e801dd1b', 'c4f8a1d9e032')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
