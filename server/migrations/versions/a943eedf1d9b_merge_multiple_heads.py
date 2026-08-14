"""merge multiple heads

Revision ID: a943eedf1d9b
Revises: 298ddf15d6e4, 3c29e4576d8c
Create Date: 2026-08-13 17:42:04.246465

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a943eedf1d9b'
down_revision = ('298ddf15d6e4', '3c29e4576d8c')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
