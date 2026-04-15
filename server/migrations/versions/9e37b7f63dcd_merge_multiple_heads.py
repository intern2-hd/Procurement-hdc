"""merge multiple heads

Revision ID: 9e37b7f63dcd
Revises: 564e7feb2ec1, 58830e569d21
Create Date: 2026-04-15 14:18:14.104933

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '9e37b7f63dcd'
down_revision = ('564e7feb2ec1', '58830e569d21')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
