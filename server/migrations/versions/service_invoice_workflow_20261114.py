"""add service invoice payment workflow fields

Revision ID: svc_inv_workflow_20261114
Revises: svc_inv_chat_assign_20261111
Create Date: 2026-11-14 13:15:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "svc_inv_workflow_20261114"
down_revision = "svc_inv_chat_assign_20261111"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {
        column["name"] for column in sa.inspect(bind).get_columns("service_invoices")
    }

    if "payment_number" not in columns:
        op.add_column(
            "service_invoices", sa.Column("payment_number", sa.String(length=255))
        )
    if "payment_utr" not in columns:
        op.add_column(
            "service_invoices", sa.Column("payment_utr", sa.String(length=255))
        )
    if "payment_amount" not in columns:
        op.add_column(
            "service_invoices", sa.Column("payment_amount", sa.Numeric(15, 2))
        )
    if "payment_date" not in columns:
        op.add_column("service_invoices", sa.Column("payment_date", sa.Date()))

    status_column = next(
        column
        for column in sa.inspect(bind).get_columns("service_invoices")
        if column["name"] == "status"
    )
    if getattr(status_column["type"], "length", 0) < 40:
        op.alter_column(
            "service_invoices",
            "status",
            existing_type=status_column["type"],
            type_=sa.String(length=40),
            existing_nullable=False,
        )

    op.execute(
        """
        UPDATE service_invoices
        SET status = CASE
            WHEN status = 'Pending' THEN 'Invoice Uploaded'
            WHEN status = 'Done' THEN 'Purchase Booking Complete'
            ELSE status
        END
        WHERE status IN ('Pending', 'Done')
        """
    )


def downgrade():
    op.execute(
        """
        UPDATE service_invoices
        SET status = CASE
            WHEN status = 'Invoice Uploaded' THEN 'Pending'
            WHEN status IN ('Purchase Booking Complete', 'Payment Complete') THEN 'Done'
            ELSE status
        END
        WHERE status IN (
            'Invoice Uploaded',
            'Purchase Booking Complete',
            'Payment Complete'
        )
        """
    )
    op.drop_column("service_invoices", "payment_date")
    op.drop_column("service_invoices", "payment_amount")
    op.drop_column("service_invoices", "payment_utr")
    op.drop_column("service_invoices", "payment_number")
    op.alter_column(
        "service_invoices",
        "status",
        existing_type=sa.String(length=40),
        type_=sa.String(length=20),
        existing_nullable=False,
    )
