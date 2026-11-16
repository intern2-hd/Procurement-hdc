"""track service invoice purchase bookings

Revision ID: svc_inv_booking_20261110
Revises: 6ce052424c67, service_invoice_po_link_20261109
Create Date: 2026-11-10 21:30:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "svc_inv_booking_20261110"
down_revision = ("6ce052424c67", "service_invoice_po_link_20261109")
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {
        column["name"] for column in inspector.get_columns("service_invoices")
    }

    if "payment_due_date" in columns:
        indexes = {
            index["name"] for index in inspector.get_indexes("service_invoices")
        }
        if "ix_service_invoices_payment_due_date" in indexes:
            op.drop_index(
                "ix_service_invoices_payment_due_date",
                table_name="service_invoices",
            )
        op.alter_column(
            "service_invoices",
            "payment_due_date",
            new_column_name="purchase_booking_due_date",
            existing_type=sa.Date(),
            existing_nullable=False,
        )
        op.create_index(
            "ix_service_invoices_purchase_booking_due_date",
            "service_invoices",
            ["purchase_booking_due_date"],
        )
        columns.remove("payment_due_date")
        columns.add("purchase_booking_due_date")

    if "paid_by" in columns:
        op.alter_column(
            "service_invoices",
            "paid_by",
            new_column_name="purchase_booked_by",
            existing_type=sa.Integer(),
            existing_nullable=True,
        )
        columns.remove("paid_by")
        columns.add("purchase_booked_by")

    if "paid_at" in columns:
        op.alter_column(
            "service_invoices",
            "paid_at",
            new_column_name="purchase_booked_at",
            existing_type=sa.DateTime(),
            existing_nullable=True,
        )
        columns.remove("paid_at")

    if "purchase_booking_voucher_number" not in columns:
        op.add_column(
            "service_invoices",
            sa.Column("purchase_booking_voucher_number", sa.String(length=255)),
        )


def downgrade():
    bind = op.get_bind()
    columns = {
        column["name"]
        for column in sa.inspect(bind).get_columns("service_invoices")
    }

    if "purchase_booking_voucher_number" in columns:
        op.drop_column("service_invoices", "purchase_booking_voucher_number")

    if "purchase_booked_by" in columns:
        op.alter_column(
            "service_invoices",
            "purchase_booked_by",
            new_column_name="paid_by",
            existing_type=sa.Integer(),
            existing_nullable=True,
        )

    if "purchase_booked_at" in columns:
        op.alter_column(
            "service_invoices",
            "purchase_booked_at",
            new_column_name="paid_at",
            existing_type=sa.DateTime(),
            existing_nullable=True,
        )

    if "purchase_booking_due_date" in columns:
        op.drop_index(
            "ix_service_invoices_purchase_booking_due_date",
            table_name="service_invoices",
        )
        op.alter_column(
            "service_invoices",
            "purchase_booking_due_date",
            new_column_name="payment_due_date",
            existing_type=sa.Date(),
            existing_nullable=False,
        )
        op.create_index(
            "ix_service_invoices_payment_due_date",
            "service_invoices",
            ["payment_due_date"],
        )
