"""merge Entra and upstream migration heads

Revision ID: d918d5529d14
Revises: 1e1b8036c278, f5a1b2c3d4e5
Create Date: 2026-10-13 12:02:21.866894

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd918d5529d14'
down_revision = ('1e1b8036c278', 'f5a1b2c3d4e5')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
