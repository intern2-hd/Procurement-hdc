"""Add npd_ticket_costings table

Revision ID: c8e1a2f3b4d5
Revises: f7a8b9c0d1e2
Create Date: 2026-11-05 10:05:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "c8e1a2f3b4d5"
down_revision = "f7a8b9c0d1e2"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "npd_ticket_costings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("npd_ticket_id", sa.Integer(), nullable=False),
        sa.Column("launch_moq", sa.Integer(), server_default="1000", nullable=False),
        sa.Column("status", sa.String(length=50), server_default="Draft", nullable=False),
        sa.Column("product_components", sa.JSON(), nullable=True),
        sa.Column("packaging_components", sa.JSON(), nullable=True),
        sa.Column("summary", sa.JSON(), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["npd_ticket_id"], ["npd_tickets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("npd_ticket_id"),
    )
    op.create_index(
        "ix_npd_ticket_costings_npd_ticket_id",
        "npd_ticket_costings",
        ["npd_ticket_id"],
        unique=True,
    )


def downgrade():
    op.drop_index("ix_npd_ticket_costings_npd_ticket_id", table_name="npd_ticket_costings")
    op.drop_table("npd_ticket_costings")
