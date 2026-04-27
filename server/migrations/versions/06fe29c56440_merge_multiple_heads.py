"""merge multiple heads

Revision ID: 06fe29c56440
Revises: 80f0111143f2, a3f1c8b2d490
Create Date: 2026-04-25 12:08:46.558151

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '06fe29c56440'
down_revision = ('80f0111143f2', 'a3f1c8b2d490')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
