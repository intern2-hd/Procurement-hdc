"""add bom_history audit table

Revision ID: f8b9c0d1e2f3
Revises: e7a1b2c3d4f5
Create Date: 2026-11-23 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = 'f8b9c0d1e2f3'
down_revision = 'e7a1b2c3d4f5'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'bom_history' not in tables:
        op.create_table(
            'bom_history',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('parent_id', sa.Integer(), nullable=False),
            sa.Column('parent_sku', sa.String(length=100), nullable=True),
            sa.Column('component_id', sa.Integer(), nullable=True),
            sa.Column('component_sku', sa.String(length=100), nullable=False),
            sa.Column('component_name', sa.String(length=255), nullable=True),
            sa.Column('action', sa.String(length=50), nullable=False),
            sa.Column('action_source', sa.String(length=100), nullable=False),
            sa.Column('context_id', sa.String(length=100), nullable=True),
            sa.Column('performed_by', sa.Integer(), nullable=True),
            sa.Column('performed_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('old_data', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
            sa.Column('new_data', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
            sa.Column('remarks', sa.Text(), nullable=True),
            sa.ForeignKeyConstraint(['component_id'], ['products.id'], ondelete='SET NULL'),
            sa.ForeignKeyConstraint(['parent_id'], ['products.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['performed_by'], ['users.id'], ondelete='SET NULL'),
            sa.PrimaryKeyConstraint('id')
        )
        with op.batch_alter_table('bom_history', schema=None) as batch_op:
            batch_op.create_index(batch_op.f('ix_bom_history_parent_id'), ['parent_id'], unique=False)
            batch_op.create_index(batch_op.f('ix_bom_history_parent_sku'), ['parent_sku'], unique=False)
            batch_op.create_index(batch_op.f('ix_bom_history_component_id'), ['component_id'], unique=False)
            batch_op.create_index(batch_op.f('ix_bom_history_component_sku'), ['component_sku'], unique=False)
            batch_op.create_index(batch_op.f('ix_bom_history_action'), ['action'], unique=False)
            batch_op.create_index(batch_op.f('ix_bom_history_performed_by'), ['performed_by'], unique=False)
            batch_op.create_index(batch_op.f('ix_bom_history_performed_at'), ['performed_at'], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'bom_history' in tables:
        with op.batch_alter_table('bom_history', schema=None) as batch_op:
            batch_op.drop_index(batch_op.f('ix_bom_history_performed_at'))
            batch_op.drop_index(batch_op.f('ix_bom_history_performed_by'))
            batch_op.drop_index(batch_op.f('ix_bom_history_action'))
            batch_op.drop_index(batch_op.f('ix_bom_history_component_sku'))
            batch_op.drop_index(batch_op.f('ix_bom_history_component_id'))
            batch_op.drop_index(batch_op.f('ix_bom_history_parent_sku'))
            batch_op.drop_index(batch_op.f('ix_bom_history_parent_id'))
        op.drop_table('bom_history')
