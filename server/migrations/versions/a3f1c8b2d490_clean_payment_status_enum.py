"""clean payment_status enum remove paid overdue

Revision ID: a3f1c8b2d490
Revises: e2700755ae41
Create Date: 2026-04-21 21:26:00.000000

"""

from alembic import op
import sqlalchemy as sa


revision = "a3f1c8b2d490"
down_revision = "e2700755ae41"
branch_labels = None
depends_on = None


def upgrade():
    # Removing enum values from Postgres requires recreating the type.
    # Step 1: Ensure no rows have the old values (should be zero after previous migration)
    op.execute(
        "UPDATE payments SET status = 'Closed' WHERE status IN ('Paid', 'Overdue')"
    )

    # Step 2: Create new clean enum type
    op.execute(
        """
        CREATE TYPE payment_status_new AS ENUM (
            'Pending',
            'Reviewed',
            'Approved',
            'Tally Updated',
            'Under Process',
            'Closed'
        )
    """
    )

    # Step 3: Alter the column to use the new type
    op.execute(
        """
        ALTER TABLE payments
        ALTER COLUMN status TYPE payment_status_new
        USING status::text::payment_status_new
    """
    )

    # Step 4: Drop the old type and rename the new one
    op.execute("DROP TYPE payment_status")
    op.execute("ALTER TYPE payment_status_new RENAME TO payment_status")


def downgrade():
    # Restore Paid back into the enum (Overdue is permanently removed)
    op.execute(
        """
        CREATE TYPE payment_status_old AS ENUM (
            'Pending',
            'Reviewed',
            'Approved',
            'Tally Updated',
            'Under Process',
            'Closed',
            'Paid'
        )
    """
    )
    op.execute(
        """
        ALTER TABLE payments
        ALTER COLUMN status TYPE payment_status_old
        USING status::text::payment_status_old
    """
    )
    op.execute("DROP TYPE payment_status")
    op.execute("ALTER TYPE payment_status_old RENAME TO payment_status")
