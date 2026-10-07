"""add_accepted_terms_drive_id_to_mr

Revision ID: a1f9c3e27b45
Revises: 4462a507533e
Create Date: 2026-09-21 13:15:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a1f9c3e27b45'
down_revision = '4462a507533e'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'mr',
        sa.Column('accepted_terms_drive_id', sa.String(length=1000), nullable=True)
    )


def downgrade():
    op.drop_column('mr', 'accepted_terms_drive_id')
