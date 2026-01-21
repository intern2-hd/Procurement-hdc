"""Merge multiple heads

Revision ID: 319c8ead02ef
Revises: 3ab97a5b6a45, 913264fd7aa2
Create Date: 2026-01-21 17:31:28.697661

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '319c8ead02ef'
down_revision = ('3ab97a5b6a45', '913264fd7aa2')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
