"""add approved_by and approved_at to porter

Revision ID: b1a2c3d4e502
Revises: a9c3d4e5f601
Create Date: 2026-09-30 14:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b1a2c3d4e502'
down_revision = 'a9c3d4e5f601'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.add_column(sa.Column('approved_by', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.create_foreign_key('fk_porter_approved_by_users', 'users', ['approved_by'], ['id'], ondelete='SET NULL')
        batch_op.create_index(batch_op.f('ix_porter_approved_by'), ['approved_by'], unique=False)


def downgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_porter_approved_by'))
        batch_op.drop_constraint('fk_porter_approved_by_users', type_='foreignkey')
        batch_op.drop_column('approved_at')
        batch_op.drop_column('approved_by')
