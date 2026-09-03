"""Aza Fashion

Revision ID: 2ec2dcbfb96f
Revises: e319537de933
Create Date: 2026-09-02 11:24:05.928560

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '2ec2dcbfb96f'
down_revision = 'e319537de933'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('aza_file_items', schema=None) as batch_op:
        # Must drop FK constraint BEFORE changing column type in Postgres
        batch_op.drop_constraint('aza_file_items_product_id_fkey', type_='foreignkey')
        batch_op.alter_column(
            'product_id',
            existing_type=sa.INTEGER(),
            type_=sa.String(length=100),
            existing_nullable=True,
            postgresql_using='product_id::text',
        )


def downgrade():
    with op.batch_alter_table('aza_file_items', schema=None) as batch_op:
        batch_op.alter_column(
            'product_id',
            existing_type=sa.String(length=100),
            type_=sa.INTEGER(),
            existing_nullable=True,
            postgresql_using='product_id::integer',
        )
        batch_op.create_foreign_key(
            'aza_file_items_product_id_fkey', 'products', ['product_id'], ['id']
        )
