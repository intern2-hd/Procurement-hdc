"""add service invoice assignment and conversation messages

Revision ID: svc_inv_chat_assign_20261111
Revises: svc_inv_booking_20261110
Create Date: 2026-11-11 23:45:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "svc_inv_chat_assign_20261111"
down_revision = "svc_inv_booking_20261110"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "service_invoices",
        sa.Column(
            "assigned_to",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.execute(
        "UPDATE service_invoices SET assigned_to = uploaded_by "
        "WHERE assigned_to IS NULL"
    )
    op.create_table(
        "service_invoice_messages",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("invoice_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["invoice_id"], ["service_invoices.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_service_invoice_messages_invoice_id",
        "service_invoice_messages",
        ["invoice_id"],
    )


def downgrade():
    op.drop_index(
        "ix_service_invoice_messages_invoice_id",
        table_name="service_invoice_messages",
    )
    op.drop_table("service_invoice_messages")
    op.drop_column("service_invoices", "assigned_to")
