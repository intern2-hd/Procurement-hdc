"""merge multiple heads

Revision ID: e8838f20f74a
Revises: c4a34f5bed24, f3bcf492c4a5
Create Date: 2026-01-02 21:28:45.327780

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e8838f20f74a'
down_revision = ('c4a34f5bed24', 'f3bcf492c4a5')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
