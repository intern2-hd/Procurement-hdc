"""merge multiple heads

Revision ID: db2c3bbd1d63
Revises: 0e30ea42e8ed, 86e9ad442495
Create Date: 2026-07-22 10:49:49.724295

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'db2c3bbd1d63'
down_revision = ('0e30ea42e8ed', '86e9ad442495')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
