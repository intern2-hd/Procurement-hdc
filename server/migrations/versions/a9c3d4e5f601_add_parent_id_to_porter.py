"""add parent_id to porter

Revision ID: a9c3d4e5f601
Revises: e8b192f41b2a
Create Date: 2026-09-30 11:22:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a9c3d4e5f601'
down_revision = 'e8b192f41b2a'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.add_column(sa.Column('parent_id', sa.Integer(), nullable=True))
        batch_op.create_foreign_key('fk_porter_parent_id_porter', 'porter', ['parent_id'], ['id'], ondelete='SET NULL')
        batch_op.create_index(batch_op.f('ix_porter_parent_id'), ['parent_id'], unique=False)


def downgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_porter_parent_id'))
        batch_op.drop_constraint('fk_porter_parent_id_porter', type_='foreignkey')
        batch_op.drop_column('parent_id')
