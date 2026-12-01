"""add user access request feature

Revision ID: f5a1b2c3d4e5
Revises: e4c891a27b3d
Create Date: 2026-10-05 13:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f5a1b2c3d4e5"
down_revision = "e4c891a27b3d"
branch_labels = None
depends_on = None


# Adds user access status and the Entra access-request review table.
def upgrade():
    # Add status column to users table
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "status",
                sa.String(length=50),
                nullable=False,
                server_default=sa.text("'active'"),
            )
        )
        batch_op.create_index("ix_users_status", ["status"], unique=False)
        batch_op.create_check_constraint(
            "ck_users_status", "status IN ('active', 'pending', 'blocked')"
        )

    # Add is_super_admin column to users table
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "is_super_admin",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("false"),
            )
        )

    # Create access_requests table
    op.create_table(
        "access_requests",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=False), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("display_name", sa.String(length=500), nullable=True),
        sa.Column("entra_tenant_id", sa.String(length=255), nullable=False),
        sa.Column("entra_object_id", sa.String(length=255), nullable=False),
        sa.Column(
            "status",
            sa.String(length=50),
            nullable=False,
            server_default=sa.text("'pending'"),
        ),
        sa.Column("assigned_role_id", sa.Integer(), nullable=True),
        sa.Column("reviewed_by", sa.Integer(), nullable=True),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["assigned_role_id"], ["user_role.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["reviewed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="access_requests_pkey"),
        sa.UniqueConstraint("entra_tenant_id", "entra_object_id", name="uq_access_requests_entra_identity"),
    )
    
    # ✅ CORRECT:
    op.create_index(
        "ix_access_requests_status_requested_at",
        "access_requests",
        ["status", "requested_at"],
        postgresql_using="btree",
        postgresql_ops={"requested_at": "DESC"},
    )
    
    # Create unique index on normalized email
    op.execute(
        "CREATE UNIQUE INDEX uq_access_requests_normalized_email ON access_requests (lower(btrim(email)))"
    )
    
    # Add check constraint for status
    op.execute(
        "ALTER TABLE access_requests ADD CONSTRAINT ck_access_requests_status CHECK (status IN ('pending', 'approved', 'blocked'))"
    )


# Removes the access-request schema added by this migration.
def downgrade():
    op.drop_table("access_requests")
    
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_index("ix_users_status")
        batch_op.drop_constraint("ck_users_status", type_="check")
        batch_op.drop_column("is_super_admin")
        batch_op.drop_column("status")
