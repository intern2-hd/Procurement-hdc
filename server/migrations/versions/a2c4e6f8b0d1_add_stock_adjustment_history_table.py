"""add stock_adjustment_history audit table

Revision ID: a2c4e6f8b0d1
Revises: f8b9c0d1e2f3
Create Date: 2026-11-23 13:10:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a2c4e6f8b0d1'
down_revision = 'f8b9c0d1e2f3'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'stock_adjustment_history' not in tables:
        op.create_table(
            'stock_adjustment_history',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('sku_id', sa.Integer(), nullable=False),
            sa.Column('sku', sa.String(length=100), nullable=False),
            sa.Column('product_name', sa.String(length=255), nullable=True),
            sa.Column('previous_stock', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('new_stock', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('difference', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('plan_id', sa.Integer(), nullable=True),
            sa.Column('plan_name', sa.String(length=255), nullable=True),
            sa.Column('action_source', sa.String(length=100), nullable=False, server_default='Manufacturing Plan'),
            sa.Column('remarks', sa.Text(), nullable=True),
            sa.Column('updated_by', sa.Integer(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(['sku_id'], ['products.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['plan_id'], ['manufacturing_plans.id'], ondelete='SET NULL'),
            sa.ForeignKeyConstraint(['updated_by'], ['users.id'], ondelete='SET NULL'),
            sa.PrimaryKeyConstraint('id')
        )
        with op.batch_alter_table('stock_adjustment_history', schema=None) as batch_op:
            batch_op.create_index(batch_op.f('ix_stock_adjustment_history_sku_id'), ['sku_id'], unique=False)
            batch_op.create_index(batch_op.f('ix_stock_adjustment_history_sku'), ['sku'], unique=False)
            batch_op.create_index(batch_op.f('ix_stock_adjustment_history_plan_id'), ['plan_id'], unique=False)
            batch_op.create_index(batch_op.f('ix_stock_adjustment_history_updated_by'), ['updated_by'], unique=False)
            batch_op.create_index(batch_op.f('ix_stock_adjustment_history_updated_at'), ['updated_at'], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'stock_adjustment_history' in tables:
        with op.batch_alter_table('stock_adjustment_history', schema=None) as batch_op:
            batch_op.drop_index(batch_op.f('ix_stock_adjustment_history_updated_at'))
            batch_op.drop_index(batch_op.f('ix_stock_adjustment_history_updated_by'))
            batch_op.drop_index(batch_op.f('ix_stock_adjustment_history_plan_id'))
            batch_op.drop_index(batch_op.f('ix_stock_adjustment_history_sku'))
            batch_op.drop_index(batch_op.f('ix_stock_adjustment_history_sku_id'))
        op.drop_table('stock_adjustment_history')

