"""adding a new Table Project Ticket table

Revision ID: 9d4ff85501d8
Revises: 6da1ed8a444d
Create Date: 2025-09-29 10:58:27.347928
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '9d4ff85501d8'
down_revision = '6da1ed8a444d'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'tickets',
        sa.Column('project_id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column('sku_id', sa.Integer(), sa.ForeignKey('products.id'), nullable=False),
        sa.Column('requester_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('owner_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('qty', sa.Integer(), nullable=False),
        sa.Column('uom', sa.String(length=50), nullable=True),
        sa.Column('deadline_date', sa.Date(), nullable=True),
        sa.Column('remarks', sa.String(length=500), nullable=True),
        sa.Column('is_new', sa.Boolean(), nullable=False, server_default=sa.sql.expression.true()),
        sa.Column('state', sa.String(length=50), nullable=False, server_default='raised'),
        sa.Column('status', sa.String(length=100), nullable=False, server_default='Ticket Raised'),
        sa.Column('approved_date', sa.Date(), nullable=True),
        sa.Column('approved_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
        sa.Column('created_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now())
    )


def downgrade():
    op.drop_table('tickets')
