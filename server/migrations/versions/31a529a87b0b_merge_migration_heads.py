"""merge migration heads

Revision ID: 31a529a87b0b
Revises: 3b3403b9a8c9, a9506824a468
Create Date: 2026-11-18 12:47:38.660367

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '31a529a87b0b'
down_revision = ('3b3403b9a8c9', 'a9506824a468')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
