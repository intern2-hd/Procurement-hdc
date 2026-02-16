"""merge multiple heads

Revision ID: 004acefc17c3
Revises: 20a239027ff7, c1a5a9b7bc36
Create Date: 2026-02-16 16:26:56.966351

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '004acefc17c3'
down_revision = ('20a239027ff7', 'c1a5a9b7bc36')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
