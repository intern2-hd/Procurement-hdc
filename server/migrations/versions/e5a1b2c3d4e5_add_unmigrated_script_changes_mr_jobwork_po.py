"""add unmigrated script changes mr jobwork po

Revision ID: e5a1b2c3d4e5
Revises: 1e1b8036c278
Create Date: 2026-10-19 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e5a1b2c3d4e5'
down_revision = '1e1b8036c278'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    # -------------------------------------------------------------
    # 1. mr_payment_timeline
    # -------------------------------------------------------------
    if 'mr_payment_timeline' in tables:
        mpt_cols = {c['name'] for c in inspector.get_columns('mr_payment_timeline')}
        if 'credit_days' not in mpt_cols:
            op.add_column('mr_payment_timeline', sa.Column('credit_days', sa.Integer(), nullable=True))
        if 'linked_delivery_label' not in mpt_cols:
            op.add_column('mr_payment_timeline', sa.Column('linked_delivery_label', sa.String(length=100), nullable=True))

    # -------------------------------------------------------------
    # 2. jobwork_plans
    # -------------------------------------------------------------
    if 'jobwork_plans' in tables:
        jwp_cols = {c['name'] for c in inspector.get_columns('jobwork_plans')}
        if 'is_returns_confirmed' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('is_returns_confirmed', sa.Boolean(), server_default=sa.text('false'), nullable=True))
        if 'returns_confirmed_at' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('returns_confirmed_at', sa.DateTime(), nullable=True))
        if 'returns_confirmed_by' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('returns_confirmed_by', sa.Integer(), nullable=True))
        if 'returns_notes' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('returns_notes', sa.Text(), nullable=True))
        if 'closed_at' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('closed_at', sa.DateTime(), nullable=True))
        if 'closed_by' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('closed_by', sa.Integer(), nullable=True))
        if 'closure_notes' not in jwp_cols:
            op.add_column('jobwork_plans', sa.Column('closure_notes', sa.Text(), nullable=True))

        # Foreign keys
        jwp_fks = {fk['name'] for fk in inspector.get_foreign_keys('jobwork_plans') if fk.get('name')}
        if 'fk_jobwork_plans_returns_confirmed_by_users' not in jwp_fks:
            try:
                op.create_foreign_key(
                    'fk_jobwork_plans_returns_confirmed_by_users',
                    'jobwork_plans', 'users',
                    ['returns_confirmed_by'], ['id']
                )
            except Exception:
                pass
        if 'fk_jobwork_plans_closed_by_users' not in jwp_fks:
            try:
                op.create_foreign_key(
                    'fk_jobwork_plans_closed_by_users',
                    'jobwork_plans', 'users',
                    ['closed_by'], ['id']
                )
            except Exception:
                pass

    # -------------------------------------------------------------
    # 3. mr
    # -------------------------------------------------------------
    if 'mr' in tables:
        mr_cols = {c['name'] for c in inspector.get_columns('mr')}
        if 'apply_quality_return_terms' not in mr_cols:
            op.add_column('mr', sa.Column('apply_quality_return_terms', sa.Boolean(), server_default=sa.text('false'), nullable=True))
        if 'logistic_cost_bearer' not in mr_cols:
            op.add_column('mr', sa.Column('logistic_cost_bearer', sa.String(length=20), nullable=True))
        if 'logistic_vendor_percentage' not in mr_cols:
            op.add_column('mr', sa.Column('logistic_vendor_percentage', sa.Numeric(precision=5, scale=2), nullable=True))
        if 'logistic_company_percentage' not in mr_cols:
            op.add_column('mr', sa.Column('logistic_company_percentage', sa.Numeric(precision=5, scale=2), nullable=True))
        if 'logistic_mode_of_transport' not in mr_cols:
            op.add_column('mr', sa.Column('logistic_mode_of_transport', sa.String(length=100), nullable=True))
        if 'vendor_coordinator' not in mr_cols:
            op.add_column('mr', sa.Column('vendor_coordinator', sa.Integer(), nullable=True))
        if 'vendor_coordinator_review_date' not in mr_cols:
            op.add_column('mr', sa.Column('vendor_coordinator_review_date', sa.DateTime(), nullable=True))
        if 'vendor_coordinator_review_by' not in mr_cols:
            op.add_column('mr', sa.Column('vendor_coordinator_review_by', sa.Integer(), nullable=True))

        mr_indexes = {idx['name'] for idx in inspector.get_indexes('mr') if idx.get('name')}
        if 'ix_mr_vendor_coordinator' not in mr_indexes:
            op.create_index('ix_mr_vendor_coordinator', 'mr', ['vendor_coordinator'], unique=False)
        if 'ix_mr_vendor_coordinator_review_date' not in mr_indexes:
            op.create_index('ix_mr_vendor_coordinator_review_date', 'mr', ['vendor_coordinator_review_date'], unique=False)
        if 'ix_mr_vendor_coordinator_review_by' not in mr_indexes:
            op.create_index('ix_mr_vendor_coordinator_review_by', 'mr', ['vendor_coordinator_review_by'], unique=False)

        mr_fks = {fk['name'] for fk in inspector.get_foreign_keys('mr') if fk.get('name')}
        if 'fk_mr_vendor_coordinator_users' not in mr_fks:
            try:
                op.create_foreign_key(
                    'fk_mr_vendor_coordinator_users',
                    'mr', 'users',
                    ['vendor_coordinator'], ['id']
                )
            except Exception:
                pass
        if 'fk_mr_vendor_coordinator_review_by_users' not in mr_fks:
            try:
                op.create_foreign_key(
                    'fk_mr_vendor_coordinator_review_by_users',
                    'mr', 'users',
                    ['vendor_coordinator_review_by'], ['id']
                )
            except Exception:
                pass

    # -------------------------------------------------------------
    # 4. PO Delivery Monitoring Tables
    # -------------------------------------------------------------
    if 'purchase_orders' not in tables:
        op.create_table(
            'purchase_orders',
            sa.Column('po_number', sa.String(length=100), primary_key=True, nullable=False),
            sa.Column('mr_id', sa.String(length=100), nullable=True),
            sa.Column('vendor', sa.String(length=255), nullable=False),
            sa.Column('po_date', sa.Date(), nullable=False),
            sa.Column('total_promised_qty', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('payment_terms', sa.String(length=255), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_purchase_orders_mr_id', 'purchase_orders', ['mr_id'], unique=False)
        op.create_index('ix_purchase_orders_vendor', 'purchase_orders', ['vendor'], unique=False)

    if 'po_lines' not in tables:
        op.create_table(
            'po_lines',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('po_number', sa.String(length=100), sa.ForeignKey('purchase_orders.po_number', ondelete='CASCADE'), nullable=False),
            sa.Column('sku', sa.String(length=100), nullable=False),
            sa.Column('promised_qty', sa.Integer(), nullable=False),
            sa.Column('original_promised_dispatch_date', sa.Date(), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_po_lines_po_number', 'po_lines', ['po_number'], unique=False)
        op.create_index('ix_po_lines_sku', 'po_lines', ['sku'], unique=False)

    if 'delivery_schedule' not in tables:
        op.create_table(
            'delivery_schedule',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('po_line_id', sa.Integer(), sa.ForeignKey('po_lines.id', ondelete='CASCADE'), nullable=False),
            sa.Column('part_no', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('parent_id', sa.Integer(), sa.ForeignKey('delivery_schedule.id'), nullable=True),
            sa.Column('planned_qty', sa.Integer(), nullable=False),
            sa.Column('planned_dispatch_date', sa.Date(), nullable=False),
            sa.Column('revised', sa.Boolean(), nullable=False, server_default=sa.text('false')),
            sa.Column('dispatch_qty', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('actual_dispatch_date', sa.Date(), nullable=True),
            sa.Column('awb', sa.String(length=100), nullable=True),
            sa.Column('receiving_date', sa.Date(), nullable=True),
            sa.Column('received_qty', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('status', sa.String(length=50), nullable=False, server_default='Pending'),
            sa.Column('delay_reason', sa.String(length=100), nullable=True),
            sa.Column('confirmed_by_vendor', sa.String(length=255), nullable=True),
            sa.Column('remarks', sa.Text(), nullable=True),
            sa.Column('created_by', sa.String(length=255), nullable=True),
            sa.Column('is_cancelled', sa.Boolean(), nullable=False, server_default=sa.text('false')),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_delivery_schedule_po_line_id', 'delivery_schedule', ['po_line_id'], unique=False)
        op.create_index('ix_delivery_schedule_planned_dispatch_date', 'delivery_schedule', ['planned_dispatch_date'], unique=False)

    if 'follow_up_log' not in tables:
        op.create_table(
            'follow_up_log',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('po_line_id', sa.Integer(), sa.ForeignKey('po_lines.id', ondelete='CASCADE'), nullable=False),
            sa.Column('followed_up_by', sa.String(length=255), nullable=False),
            sa.Column('follow_up_date', sa.DateTime(), nullable=False),
            sa.Column('vendor_contact', sa.String(length=255), nullable=True),
            sa.Column('vendor_response', sa.Text(), nullable=False),
            sa.Column('next_follow_up_date', sa.Date(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_follow_up_log_po_line_id', 'follow_up_log', ['po_line_id'], unique=False)

    if 'payment_timeline' not in tables:
        op.create_table(
            'payment_timeline',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('po_number', sa.String(length=100), sa.ForeignKey('purchase_orders.po_number', ondelete='CASCADE'), nullable=False),
            sa.Column('milestone', sa.String(length=100), nullable=False),
            sa.Column('amount', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('due_date', sa.Date(), nullable=False),
            sa.Column('paid_date', sa.Date(), nullable=True),
            sa.Column('status', sa.String(length=50), nullable=False, server_default='Pending'),
            sa.Column('created_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_payment_timeline_po_number', 'payment_timeline', ['po_number'], unique=False)

    if 'audit_log' not in tables:
        op.create_table(
            'audit_log',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('entity_name', sa.String(length=100), nullable=False),
            sa.Column('entity_id', sa.String(length=100), nullable=False),
            sa.Column('action', sa.String(length=50), nullable=False),
            sa.Column('old_value', sa.JSON(), nullable=True),
            sa.Column('new_value', sa.JSON(), nullable=True),
            sa.Column('user_id', sa.String(length=255), nullable=True),
            sa.Column('timestamp', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_audit_log_entity_name', 'audit_log', ['entity_name'], unique=False)
        op.create_index('ix_audit_log_entity_id', 'audit_log', ['entity_id'], unique=False)

    if 'data_issue_log' not in tables:
        op.create_table(
            'data_issue_log',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('source', sa.String(length=100), nullable=False, server_default='Import'),
            sa.Column('row_number', sa.Integer(), nullable=True),
            sa.Column('raw_data', sa.JSON(), nullable=True),
            sa.Column('issue_type', sa.String(length=100), nullable=False),
            sa.Column('description', sa.Text(), nullable=False),
            sa.Column('resolved', sa.Boolean(), nullable=False, server_default=sa.text('false')),
            sa.Column('created_at', sa.DateTime(), nullable=False),
        )


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    # PO monitoring tables
    for tbl in ['data_issue_log', 'audit_log', 'payment_timeline', 'follow_up_log', 'delivery_schedule', 'po_lines', 'purchase_orders']:
        if tbl in tables:
            op.drop_table(tbl)

    # mr columns
    if 'mr' in tables:
        mr_cols = {c['name'] for c in inspector.get_columns('mr')}
        mr_indexes = {idx['name'] for idx in inspector.get_indexes('mr') if idx.get('name')}
        for idx in ['ix_mr_vendor_coordinator', 'ix_mr_vendor_coordinator_review_date', 'ix_mr_vendor_coordinator_review_by']:
            if idx in mr_indexes:
                op.drop_index(idx, table_name='mr')
        with op.batch_alter_table('mr', schema=None) as batch_op:
            for col in ['vendor_coordinator_review_by', 'vendor_coordinator_review_date', 'vendor_coordinator',
                        'logistic_mode_of_transport', 'logistic_company_percentage', 'logistic_vendor_percentage',
                        'logistic_cost_bearer', 'apply_quality_return_terms']:
                if col in mr_cols:
                    batch_op.drop_column(col)

    # jobwork_plans columns
    if 'jobwork_plans' in tables:
        jwp_cols = {c['name'] for c in inspector.get_columns('jobwork_plans')}
        with op.batch_alter_table('jobwork_plans', schema=None) as batch_op:
            for col in ['closure_notes', 'closed_by', 'closed_at', 'returns_notes', 'returns_confirmed_by', 'returns_confirmed_at', 'is_returns_confirmed']:
                if col in jwp_cols:
                    batch_op.drop_column(col)

    # mr_payment_timeline columns
    if 'mr_payment_timeline' in tables:
        mpt_cols = {c['name'] for c in inspector.get_columns('mr_payment_timeline')}
        with op.batch_alter_table('mr_payment_timeline', schema=None) as batch_op:
            if 'linked_delivery_label' in mpt_cols:
                batch_op.drop_column('linked_delivery_label')
            if 'credit_days' in mpt_cols:
                batch_op.drop_column('credit_days')
