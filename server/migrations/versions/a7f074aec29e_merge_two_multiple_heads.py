"""merge two multiple heads ./

Revision ID: a7f074aec29e
Revises: 502825e1430d, b8c4e1f2a356
Create Date: 2026-10-08 18:55:42.890584

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a7f074aec29e'
down_revision = ('502825e1430d', 'b8c4e1f2a356')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
