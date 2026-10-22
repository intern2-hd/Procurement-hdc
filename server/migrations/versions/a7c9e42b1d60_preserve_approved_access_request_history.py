"""Preserve approved access request history.

Revision ID: a7c9e42b1d60
Revises: e2f7a6c91b30
Create Date: 2026-10-14 00:00:00.000000

This revision ID was previously used for cleanup of approved access requests.
The cleanup was withdrawn. Keep this no-op revision so databases that already
recorded the ID can resolve it and downgrade safely without deleting more rows.
"""

revision = "a7c9e42b1d60"
down_revision = "e2f7a6c91b30"
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
