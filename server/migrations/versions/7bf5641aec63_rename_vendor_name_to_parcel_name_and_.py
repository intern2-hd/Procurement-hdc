"""rename vendor_name to parcel_name and add vendor_name

Revision ID: 7bf5641aec63
Revises: a53456bd3d40
Create Date: 2025-11-19 22:00:07.704853

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '7bf5641aec63'
down_revision = 'a53456bd3d40'
branch_labels = None
depends_on = None


def upgrade():
    # STEP 1 → Rename existing parcel_name to parcel_name_old (only if exists)
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='gate_entries'
                AND column_name='parcel_name'
            ) THEN
                ALTER TABLE gate_entries RENAME COLUMN parcel_name TO parcel_name_old;
            END IF;
        END $$;
    """)

    # STEP 2 → Rename vendor_name → parcel_name (only if vendor_name exists)
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='gate_entries'
                AND column_name='vendor_name'
            ) THEN
                ALTER TABLE gate_entries RENAME COLUMN vendor_name TO parcel_name;
            END IF;
        END $$;
    """)

    # STEP 3 → Add new vendor_name column (only if not exists)
    op.execute("""
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='gate_entries'
                AND column_name='vendor_name'
            ) THEN
                ALTER TABLE gate_entries ADD COLUMN vendor_name VARCHAR(255);
            END IF;
        END $$;
    """)

    # STEP 4 → Drop old parcel_name_old column if exists
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='gate_entries'
                AND column_name='parcel_name_old'
            ) THEN
                ALTER TABLE gate_entries DROP COLUMN parcel_name_old;
            END IF;
        END $$;
    """)


def downgrade():
    pass
