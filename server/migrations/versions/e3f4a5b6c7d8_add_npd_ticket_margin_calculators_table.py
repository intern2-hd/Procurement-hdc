"""add npd ticket margin calculators table

Revision ID: e3f4a5b6c7d8
Revises: da17aff43fb1
Create Date: 2026-11-06 10:05:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e3f4a5b6c7d8'
down_revision = 'da17aff43fb1'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'npd_ticket_margin_calculators',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('npd_ticket_id', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='Draft'),
        sa.Column('calculators', sa.JSON(), nullable=True),
        sa.Column('submitted_by', sa.Integer(), nullable=True),
        sa.Column('submitted_at', sa.DateTime(), nullable=True),
        sa.Column('submission_notes', sa.String(length=500), nullable=True),
        sa.Column('approved_by', sa.Integer(), nullable=True),
        sa.Column('approved_at', sa.DateTime(), nullable=True),
        sa.Column('approval_remarks', sa.String(length=500), nullable=True),
        sa.Column('created_by', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_by', sa.Integer(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['approved_by'], ['users.id'], ),
        sa.ForeignKeyConstraint(['created_by'], ['users.id'], ),
        sa.ForeignKeyConstraint(['npd_ticket_id'], ['npd_tickets.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['submitted_by'], ['users.id'], ),
        sa.ForeignKeyConstraint(['updated_by'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('npd_ticket_id')
    )
    op.create_index(op.f('ix_npd_ticket_margin_calculators_npd_ticket_id'), 'npd_ticket_margin_calculators', ['npd_ticket_id'], unique=True)


def downgrade():
    op.drop_index(op.f('ix_npd_ticket_margin_calculators_npd_ticket_id'), table_name='npd_ticket_margin_calculators')
    op.drop_table('npd_ticket_margin_calculators')
