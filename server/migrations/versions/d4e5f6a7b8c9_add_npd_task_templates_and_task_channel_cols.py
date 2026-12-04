"""add npd_task_templates table and task channel/collection/template tracking columns

Revision ID: d4e5f6a7b8c9
Revises: b3d5f7a9c1e2
Create Date: 2026-12-02 17:12:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd4e5f6a7b8c9'
down_revision = '243ec9578ef7'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'npd_task_templates' not in tables:
        op.create_table(
            'npd_task_templates',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('channel', sa.String(length=100), nullable=True),
            sa.Column('collection', sa.String(length=255), nullable=True),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('status', sa.String(length=50), nullable=False, server_default='Published'),
            sa.Column('tasks', sa.JSON(), nullable=False),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('true')),
            sa.Column('created_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.text('NOW()')),
            sa.Column('updated_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.text('NOW()')),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index('ix_npd_task_templates_channel', 'npd_task_templates', ['channel'], unique=False)
        op.create_index('ix_npd_task_templates_collection', 'npd_task_templates', ['collection'], unique=False)
        op.create_index('ix_npd_task_templates_status', 'npd_task_templates', ['status'], unique=False)

    ticket_cols = [c['name'] for c in inspector.get_columns('npd_tickets')]
    if 'applied_template_ids' not in ticket_cols:
        op.add_column('npd_tickets', sa.Column('applied_template_ids', sa.JSON(), nullable=True))

    task_cols = [c['name'] for c in inspector.get_columns('npd_tasks')]
    if 'channel' not in task_cols:
        op.add_column('npd_tasks', sa.Column('channel', sa.String(length=100), nullable=True))
        op.create_index('ix_npd_tasks_channel', 'npd_tasks', ['channel'], unique=False)

    if 'collection_part' not in task_cols:
        op.add_column('npd_tasks', sa.Column('collection_part', sa.String(length=255), nullable=True))

    if 'template_id' not in task_cols:
        op.add_column(
            'npd_tasks',
            sa.Column(
                'template_id',
                sa.Integer(),
                sa.ForeignKey('npd_task_templates.id', ondelete='SET NULL'),
                nullable=True,
            ),
        )
        op.create_index('ix_npd_tasks_template_id', 'npd_tasks', ['template_id'], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'npd_tasks' in tables:
        task_cols = [c['name'] for c in inspector.get_columns('npd_tasks')]
        if 'template_id' in task_cols:
            op.drop_index('ix_npd_tasks_template_id', table_name='npd_tasks')
            op.drop_column('npd_tasks', 'template_id')
        if 'collection_part' in task_cols:
            op.drop_column('npd_tasks', 'collection_part')
        if 'channel' in task_cols:
            op.drop_index('ix_npd_tasks_channel', table_name='npd_tasks')
            op.drop_column('npd_tasks', 'channel')

    if 'npd_tickets' in tables:
        ticket_cols = [c['name'] for c in inspector.get_columns('npd_tickets')]
        if 'applied_template_ids' in ticket_cols:
            op.drop_column('npd_tickets', 'applied_template_ids')

    if 'npd_task_templates' in tables:
        op.drop_index('ix_npd_task_templates_status', table_name='npd_task_templates')
        op.drop_index('ix_npd_task_templates_collection', table_name='npd_task_templates')
        op.drop_index('ix_npd_task_templates_channel', table_name='npd_task_templates')
        op.drop_table('npd_task_templates')

