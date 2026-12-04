"""add remarks column to jobwork_plan_items

Revision ID: f1a2b3c4d5e6
Revises: e5f6a7b8c9d0
Create Date: 2026-12-04 10:55:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f1a2b3c4d5e6'
down_revision = 'e5f6a7b8c9d0'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('jobwork_plan_items')]

    if 'remarks' not in columns:
        op.add_column(
            'jobwork_plan_items',
            sa.Column('remarks', sa.Text(), nullable=True)
        )


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('jobwork_plan_items')]

    if 'remarks' in columns:
        op.drop_column('jobwork_plan_items', 'remarks')
