"""add returns tracking columns to jobwork_plan_items

Revision ID: b3d5f7a9c1e2
Revises: a2c4e6f8b0d1
Create Date: 2026-11-23 15:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b3d5f7a9c1e2'
down_revision = 'a2c4e6f8b0d1'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('jobwork_plan_items')]

    if 'is_returns_confirmed' not in columns:
        op.add_column(
            'jobwork_plan_items',
            sa.Column('is_returns_confirmed', sa.Boolean(), nullable=True, server_default=sa.text('false'))
        )

    if 'returns_confirmed_at' not in columns:
        op.add_column(
            'jobwork_plan_items',
            sa.Column('returns_confirmed_at', sa.DateTime(timezone=True), nullable=True)
        )

    if 'returns_confirmed_by' not in columns:
        op.add_column(
            'jobwork_plan_items',
            sa.Column('returns_confirmed_by', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True)
        )

    if 'returns_notes' not in columns:
        op.add_column(
            'jobwork_plan_items',
            sa.Column('returns_notes', sa.Text(), nullable=True)
        )


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('jobwork_plan_items')]

    if 'returns_notes' in columns:
        op.drop_column('jobwork_plan_items', 'returns_notes')
    if 'returns_confirmed_by' in columns:
        op.drop_column('jobwork_plan_items', 'returns_confirmed_by')
    if 'returns_confirmed_at' in columns:
        op.drop_column('jobwork_plan_items', 'returns_confirmed_at')
    if 'is_returns_confirmed' in columns:
        op.drop_column('jobwork_plan_items', 'is_returns_confirmed')

