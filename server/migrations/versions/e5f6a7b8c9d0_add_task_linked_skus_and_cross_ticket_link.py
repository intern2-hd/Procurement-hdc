"""add linked_skus and cross-ticket task linking columns to npd_tasks

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-03 11:50:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e5f6a7b8c9d0'
down_revision = 'd4e5f6a7b8c9'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    task_cols = [c['name'] for c in inspector.get_columns('npd_tasks')]

    if 'linked_skus' not in task_cols:
        op.add_column('npd_tasks', sa.Column('linked_skus', sa.JSON(), nullable=True))

    if 'linked_source_task_id' not in task_cols:
        op.add_column(
            'npd_tasks',
            sa.Column(
                'linked_source_task_id',
                sa.Integer(),
                sa.ForeignKey('npd_tasks.id', ondelete='SET NULL'),
                nullable=True,
            ),
        )
        op.create_index('ix_npd_tasks_linked_source_task_id', 'npd_tasks', ['linked_source_task_id'], unique=False)

    if 'linked_source_ticket_id' not in task_cols:
        op.add_column(
            'npd_tasks',
            sa.Column(
                'linked_source_ticket_id',
                sa.Integer(),
                sa.ForeignKey('npd_tickets.id', ondelete='SET NULL'),
                nullable=True,
            ),
        )
        op.create_index('ix_npd_tasks_linked_source_ticket_id', 'npd_tasks', ['linked_source_ticket_id'], unique=False)

    if 'sync_linked_status' not in task_cols:
        op.add_column(
            'npd_tasks',
            sa.Column(
                'sync_linked_status',
                sa.Boolean(),
                nullable=False,
                server_default=sa.text('false'),
            ),
        )


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    task_cols = [c['name'] for c in inspector.get_columns('npd_tasks')]

    if 'sync_linked_status' in task_cols:
        op.drop_column('npd_tasks', 'sync_linked_status')
    if 'linked_source_ticket_id' in task_cols:
        op.drop_index('ix_npd_tasks_linked_source_ticket_id', table_name='npd_tasks')
        op.drop_column('npd_tasks', 'linked_source_ticket_id')
    if 'linked_source_task_id' in task_cols:
        op.drop_index('ix_npd_tasks_linked_source_task_id', table_name='npd_tasks')
        op.drop_column('npd_tasks', 'linked_source_task_id')
    if 'linked_skus' in task_cols:
        op.drop_column('npd_tasks', 'linked_skus')
