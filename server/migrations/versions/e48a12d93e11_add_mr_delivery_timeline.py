"""add mr_delivery_timeline

Revision ID: e48a12d93e11
Revises: 322c9fc2ddbb
Create Date: 2026-09-15 15:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e48a12d93e11'
down_revision = '322c9fc2ddbb'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'mr_delivery_timeline' not in tables:
        op.create_table(
            'mr_delivery_timeline',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('mrid', sa.Integer(), nullable=False),
            sa.Column('skuid', sa.Integer(), nullable=False),
            sa.Column('delivery_label', sa.String(length=100), nullable=True),
            sa.Column('delivery_date', sa.Date(), nullable=False),
            sa.Column('quantity', sa.Float(), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(['mrid'], ['mr.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['skuid'], ['products.id'], ),
            sa.PrimaryKeyConstraint('id')
        )
        with op.batch_alter_table('mr_delivery_timeline', schema=None) as batch_op:
            batch_op.create_index(batch_op.f('ix_mr_delivery_timeline_mrid'), ['mrid'], unique=False)
            batch_op.create_index(batch_op.f('ix_mr_delivery_timeline_skuid'), ['skuid'], unique=False)
    else:
        existing_indexes = [idx['name'] for idx in inspector.get_indexes('mr_delivery_timeline')]
        with op.batch_alter_table('mr_delivery_timeline', schema=None) as batch_op:
            if 'ix_mr_delivery_timeline_mrid' not in existing_indexes:
                batch_op.create_index(batch_op.f('ix_mr_delivery_timeline_mrid'), ['mrid'], unique=False)
            if 'ix_mr_delivery_timeline_skuid' not in existing_indexes:
                batch_op.create_index(batch_op.f('ix_mr_delivery_timeline_skuid'), ['skuid'], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()
    if 'mr_delivery_timeline' in tables:
        existing_indexes = [idx['name'] for idx in inspector.get_indexes('mr_delivery_timeline')]
        with op.batch_alter_table('mr_delivery_timeline', schema=None) as batch_op:
            if 'ix_mr_delivery_timeline_skuid' in existing_indexes:
                batch_op.drop_index(batch_op.f('ix_mr_delivery_timeline_skuid'))
            if 'ix_mr_delivery_timeline_mrid' in existing_indexes:
                batch_op.drop_index(batch_op.f('ix_mr_delivery_timeline_mrid'))
        op.drop_table('mr_delivery_timeline')
