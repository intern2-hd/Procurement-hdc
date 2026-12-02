"""Merge Entra and Job Work migration heads

Revision ID: 243ec9578ef7
Revises: a7c9e42b1d60, b3d5f7a9c1e2
Create Date: 2026-11-30 16:49:07.761489

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '243ec9578ef7'
down_revision = ('a7c9e42b1d60', 'b3d5f7a9c1e2')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
