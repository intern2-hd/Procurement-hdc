"""merge multiple heads

Revision ID: 56e6c2f0cebd
Revises: 5967556ecebd, 6bef376622ca
Create Date: 2026-04-07 10:56:33.482486

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '56e6c2f0cebd'
down_revision = ('5967556ecebd', '6bef376622ca')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
