"""add mode_of_transportation to quality_return_terms

Revision ID: a19c4b72ef31
Revises: f92b43a89e22
Create Date: 2026-09-17 12:57:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a19c4b72ef31'
down_revision = 'f92b43a89e22'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'quality_return_terms',
        sa.Column('mode_of_transportation', sa.String(length=100), nullable=True)
    )


def downgrade():
    op.drop_column('quality_return_terms', 'mode_of_transportation')
