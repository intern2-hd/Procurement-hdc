"""create service invoice tracker table

Revision ID: service_invoice_tracker_20261108
Revises: f5a6b7c8d9e0
Create Date: 2026-11-08 15:45:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "service_invoice_tracker_20261108"
down_revision = "f5a6b7c8d9e0"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "service_invoices" not in inspector.get_table_names():
        op.create_table(
            "service_invoices",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("invoice_number", sa.String(length=150), nullable=True),
            sa.Column("bill_to_name", sa.String(length=255), nullable=True),
            sa.Column("billing_address", sa.Text(), nullable=True),
            sa.Column("sold_by", sa.String(length=255), nullable=True),
            sa.Column("seller_address", sa.Text(), nullable=True),
            sa.Column("payment_transaction_id", sa.String(length=255), nullable=True),
            sa.Column("invoice_date", sa.Date(), nullable=True),
            sa.Column("invoice_time", sa.Time(), nullable=True),
            sa.Column("invoice_value", sa.Numeric(precision=15, scale=2), nullable=True),
            sa.Column("payment_mode", sa.String(length=100), nullable=True),
            sa.Column("payment_due_date", sa.Date(), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="Pending"),
            sa.Column("invoice_file_name", sa.String(length=500), nullable=False),
            sa.Column("invoice_file_path", sa.String(length=1200), nullable=False),
            sa.Column("invoice_file_storage", sa.String(length=20), nullable=False, server_default="local"),
            sa.Column("uploaded_by", sa.Integer(), nullable=True),
            sa.Column("paid_by", sa.Integer(), nullable=True),
            sa.Column("paid_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["uploaded_by"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["paid_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        inspector = sa.inspect(bind)
    else:
        expected_columns = {
            "id",
            "invoice_number",
            "bill_to_name",
            "billing_address",
            "sold_by",
            "seller_address",
            "payment_transaction_id",
            "invoice_date",
            "invoice_time",
            "invoice_value",
            "payment_mode",
            "payment_due_date",
            "status",
            "invoice_file_name",
            "invoice_file_path",
            "invoice_file_storage",
            "uploaded_by",
            "paid_by",
            "paid_at",
            "created_at",
            "updated_at",
        }
        existing_columns = {
            column["name"] for column in inspector.get_columns("service_invoices")
        }
        if not expected_columns.issubset(existing_columns):
            raise RuntimeError(
                "Existing service_invoices table does not match the expected schema"
            )

    existing_indexes = {
        index["name"] for index in inspector.get_indexes("service_invoices")
    }
    indexes = {
        "ix_service_invoices_invoice_number": "invoice_number",
        "ix_service_invoices_invoice_date": "invoice_date",
        "ix_service_invoices_payment_due_date": "payment_due_date",
        "ix_service_invoices_payment_transaction_id": "payment_transaction_id",
        "ix_service_invoices_status": "status",
    }
    for index_name, column_name in indexes.items():
        if index_name not in existing_indexes:
            op.create_index(index_name, "service_invoices", [column_name])


def downgrade():
    op.drop_index("ix_service_invoices_status", table_name="service_invoices")
    op.drop_index("ix_service_invoices_payment_transaction_id", table_name="service_invoices")
    op.drop_index("ix_service_invoices_payment_due_date", table_name="service_invoices")
    op.drop_index("ix_service_invoices_invoice_date", table_name="service_invoices")
    op.drop_index("ix_service_invoices_invoice_number", table_name="service_invoices")
    op.drop_table("service_invoices")
