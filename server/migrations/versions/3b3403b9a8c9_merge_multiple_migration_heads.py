"""merge multiple migration heads

Revision ID: 3b3403b9a8c9
Revises: b1c2d3e4f5a6, svc_inv_workflow_20261114
Create Date: 2026-11-18 10:49:57.128269

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '3b3403b9a8c9'
down_revision = ('b1c2d3e4f5a6', 'svc_inv_workflow_20261114')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
