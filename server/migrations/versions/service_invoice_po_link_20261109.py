"""link service invoices to vendors and purchase orders

Revision ID: service_invoice_po_link_20261109
Revises: service_invoice_tracker_20261108
Create Date: 2026-11-09 19:20:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "service_invoice_po_link_20261109"
down_revision = "service_invoice_tracker_20261108"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {
        column["name"] for column in inspector.get_columns("service_invoices")
    }

    if "vendor_name" not in columns:
        op.add_column(
            "service_invoices", sa.Column("vendor_name", sa.String(length=255))
        )
    if "purchase_order_number" not in columns:
        op.add_column(
            "service_invoices",
            sa.Column("purchase_order_number", sa.String(length=100)),
        )

    indexes = {
        index["name"] for index in sa.inspect(bind).get_indexes("service_invoices")
    }
    if "ix_service_invoices_purchase_order_number" not in indexes:
        op.create_index(
            "ix_service_invoices_purchase_order_number",
            "service_invoices",
            ["purchase_order_number"],
        )


def downgrade():
    op.drop_index(
        "ix_service_invoices_purchase_order_number", table_name="service_invoices"
    )
    op.drop_column("service_invoices", "purchase_order_number")
    op.drop_column("service_invoices", "vendor_name")
