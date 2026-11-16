import enum
from core import db
from core.libs import helpers


HERO_CHANNELS = [
    "Shopify",
    "Blinkit",
    "Nordstrom",
    "Nykaa",
    "Nykaa Fashion",
    "Myntraa",
    "AJIODS",
    "Amazon.in",
    "Flipkart",
    "Offline Orders",
]


class HeroSKUPriorityEnum(enum.Enum):
    DIAMOND = "Diamond"
    HERO = "Hero"
    NORMAL = "Normal"


class HeroSKUTarget(db.Model):
    """
    Stores month-wise, channel-wise target quantities for Hero SKUs per revision.
    This is the source of truth for Hero SKU planning.
    On save, the product_mtd_sales table is also upserted with the same targets.
    """

    __tablename__ = "hero_sku_targets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    channel_name = db.Column(db.String(100), nullable=False, index=True)
    month = db.Column(
        db.String(7), nullable=False, index=True
    )  # "YYYY-MM" format, e.g. "2026-06"
    revision = db.Column(
        db.Integer, nullable=False, default=0, server_default="0", index=True
    )
    sales_qty = db.Column(db.Float, nullable=False, default=0.0)
    inventory_qty = db.Column(db.Float, nullable=False, default=0.0)
    asp = db.Column(db.Float, nullable=False, default=0.0)

    priority = db.Column(
        db.Enum(HeroSKUPriorityEnum),
        default=HeroSKUPriorityEnum.NORMAL,
        nullable=False,
    )

    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    # Relationship back to product for easy ASP access
    product = db.relationship(
        "Product", foreign_keys=[sku], primaryjoin="HeroSKUTarget.sku == Product.sku"
    )

    __table_args__ = (
        db.UniqueConstraint(
            "sku",
            "channel_name",
            "month",
            "revision",
            name="unique_hero_sku_channel_month_revision",
        ),
    )


class HeroSKUReadyDate(db.Model):
    """
    Stores SKU-level channel ready-by dates for inventory delivery expectations per month revision.
    Supports single or multiple delivery splits per channel/SKU.
    """

    __tablename__ = "hero_sku_ready_dates"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    channel_name = db.Column(db.String(100), nullable=False, index=True)
    month = db.Column(db.String(7), nullable=False, index=True)  # "YYYY-MM"
    revision = db.Column(db.Integer, nullable=False, default=0, index=True)
    ready_by_date = db.Column(db.Date, nullable=False)
    qty = db.Column(db.Float, nullable=False, default=0.0)

    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    product = db.relationship(
        "Product", foreign_keys=[sku], primaryjoin="HeroSKUReadyDate.sku == Product.sku"
    )


class HeroMonthLock(db.Model):
    """
    Tracks months and revisions that have been manually locked by an admin.
    Only admins can lock/unlock months for a specific revision.
    """

    __tablename__ = "hero_month_locks"

    month = db.Column(
        db.String(7), primary_key=True
    )  # "YYYY-MM" format, e.g. "2026-06"
    revision = db.Column(db.Integer, primary_key=True, default=0, server_default="0")
    locked_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
    )
    locked_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class HeroSKUPlanStatusEnum(enum.Enum):
    DRAFT = "Draft"
    CONFIRMED = "Confirmed"
    COMPLETED = "Completed"
    PR_RAISED = "PR Raised"
    TICKET_RAISED = "Ticket Raised"
    PURCHASE_LIST_RAISED = "Purchase List Raised"


class HeroSKUPlanItemStatusEnum(enum.Enum):
    PLANNED = "Planned"
    DOCS_RAISED = "Docs Raised"


class HeroDocumentTypeEnum(enum.Enum):
    PR = "PR"
    TICKET = "Ticket"
    PURCHASE_LIST = "Purchase List"


class HeroSKUPlan(db.Model):
    """
    Groups locked months into a single production plan.
    """

    __tablename__ = "hero_sku_plans"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    name = db.Column(
        db.String(100), nullable=False, index=True
    )  # e.g. JUN_JULY_AUG_2026
    months = db.Column(db.JSON, nullable=False)  # e.g. ["2026-06", "2026-07"]
    revisions = db.Column(db.JSON, nullable=True)  # e.g. {"2026-06": 0, "2026-07": 1}

    status = db.Column(
        db.Enum(HeroSKUPlanStatusEnum),
        nullable=False,
        default=HeroSKUPlanStatusEnum.DRAFT,
        index=True,
    )

    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)
    created_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class HeroSKUPlanItem(db.Model):
    """
    Stores the aggregated net required and editable planned qty for an SKU in a Plan.
    Replaces old HeroSKUPlan.
    """

    __tablename__ = "hero_sku_plan_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(
        db.Integer,
        db.ForeignKey("hero_sku_plans.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    net_required_qty = db.Column(db.Float, nullable=False, default=0.0)
    planned_qty = db.Column(db.Float, nullable=False, default=0.0)

    # Snapshot fields captured at the time of plan draft/lock
    snapshot_available_stock = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_in_assemble_qty = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_open_po_qty = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_pr_pending_qty = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_prior_target_deduction = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_ticket_requested_qty = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_ticket_completion_qty = db.Column(db.Float, nullable=False, default=0.0)
    snapshot_total_target = db.Column(db.Float, nullable=False, default=0.0)

    status = db.Column(
        db.Enum(HeroSKUPlanItemStatusEnum),
        nullable=False,
        default=HeroSKUPlanItemStatusEnum.PLANNED,
        index=True,
    )

    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    product = db.relationship(
        "Product", foreign_keys=[sku], primaryjoin="HeroSKUPlanItem.sku == Product.sku"
    )
    plan = db.relationship(
        "HeroSKUPlan",
        backref=db.backref("items", lazy=True, cascade="all, delete-orphan"),
    )

    __table_args__ = (
        db.UniqueConstraint("plan_id", "sku", name="unique_hero_sku_plan_item_sku"),
    )


class HeroSKUPlanDocument(db.Model):
    """
    Links a HeroSKUPlan to its raised PRs, Tickets, or Purchase Lists.
    Supports multiple documents per plan (e.g. for supplementary planning).
    """

    __tablename__ = "hero_sku_plan_documents"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(
        db.Integer,
        db.ForeignKey("hero_sku_plans.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    document_type = db.Column(
        db.Enum(HeroDocumentTypeEnum),
        nullable=False,
        index=True,
    )
    document_id = db.Column(db.Integer, nullable=False, index=True)

    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)
    created_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class HeroSKUAllocationLog(db.Model):
    """
    Tracks allocation of received quantities from Plan Documents back to specific Channels and Months.
    """

    __tablename__ = "hero_sku_allocation_logs"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    plan_id = db.Column(
        db.Integer,
        db.ForeignKey("hero_sku_plans.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    document_type = db.Column(
        db.Enum(HeroDocumentTypeEnum),
        nullable=True,
        index=True,
    )
    document_id = db.Column(db.Integer, nullable=True, index=True)

    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    channel_name = db.Column(db.String(100), nullable=False, index=True)
    month = db.Column(db.String(7), nullable=False, index=True)
    # Revision of HeroSKUTarget this allocation was booked against.
    # Provenance only — readers must NOT filter by it.  Allocation is a virtual
    # reservation against a target, so a later revision does not release it;
    # summing across revisions for a (sku, channel, month) is always correct.
    revision = db.Column(
        db.Integer, nullable=False, default=0, server_default="0", index=True
    )

    allocated_qty = db.Column(db.Float, nullable=False, default=0.0)

    allocated_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now_aware
    )
    allocated_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    # Added to support mapping unallocated stock directly (if needed)
    remarks = db.Column(db.Text, nullable=True)


class HeroAllocationBucket(db.Model):
    """
    Tracks the pool of unallocated physical inventory for a SKU in a specific month.
    This bucket is filled by Gate Entries (procured) and Tickets (in-house) for targeted SKUs.
    """

    __tablename__ = "hero_allocation_buckets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    month = db.Column(db.String(7), nullable=False, index=True)  # "YYYY-MM"
    unallocated_qty = db.Column(db.Float, nullable=False, default=0.0)
    bundle_reserved_qty = db.Column(db.Float, nullable=False, default=0.0)

    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    __table_args__ = (
        db.UniqueConstraint(
            "sku", "month", name="unique_hero_allocation_bucket_sku_month"
        ),
    )


class HeroAllocationInwardLog(db.Model):
    """
    Audit trail for every inward event that added to the HeroAllocationBucket.
    """

    __tablename__ = "hero_allocation_inward_logs"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_type = db.Column(
        db.String(50), nullable=False
    )  # e.g. "GATE_ENTRY", "TICKET"
    source_id = db.Column(db.Integer, nullable=False)
    qty_inwarded = db.Column(db.Float, nullable=False, default=0.0)

    timestamp = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now_aware)


class HeroMonthlySnapshot(db.Model):
    """
    Captures the live stock at the end of the month via Cron job.
    """

    __tablename__ = "hero_monthly_snapshots"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    month = db.Column(db.String(7), nullable=False, index=True)  # "YYYY-MM"
    captured_stock = db.Column(db.Float, nullable=False, default=0.0)

    captured_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now_aware
    )

    __table_args__ = (
        db.UniqueConstraint("sku", "month", name="unique_hero_snapshot_sku_month"),
    )


class HeroSKUTargetChangeLog(db.Model):
    """
    Audit log for tracking modifications to hero SKU targets.
    Logs changes to sales_qty, inventory_qty, asp, priority, ready_by_date, or additions/deletions.
    Can be created via manual edit or bulk sheet upload.
    """

    __tablename__ = "hero_sku_target_change_logs"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    month = db.Column(db.String(7), nullable=False, index=True)  # "YYYY-MM"
    revision = db.Column(db.Integer, nullable=False, default=0, index=True)
    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    channel_name = db.Column(db.String(100), nullable=True, index=True)

    action = db.Column(
        db.String(50), nullable=False, default="UPDATED", index=True
    )  # "ADDED", "UPDATED", "REMOVED"
    field_name = db.Column(
        db.String(50), nullable=True, index=True
    )  # "sales_qty", "inventory_qty", "asp", "priority", "ready_by_date", "target", "sku_row"
    old_value = db.Column(db.Text, nullable=True)
    new_value = db.Column(db.Text, nullable=True)
    source = db.Column(
        db.String(50), nullable=False, default="MANUAL"
    )  # "MANUAL", "BULK_UPLOAD", "DELETE"

    changed_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    changed_by_name = db.Column(db.String(100), nullable=True)

    created_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now_aware, index=True
    )

    product = db.relationship(
        "Product",
        foreign_keys=[sku],
        primaryjoin="HeroSKUTargetChangeLog.sku == Product.sku",
    )
    user = db.relationship(
        "User",
        foreign_keys=[changed_by],
        primaryjoin="HeroSKUTargetChangeLog.changed_by == User.id",
    )
