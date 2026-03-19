import enum
from core import db
from core.libs import helpers


class ImageIssueEnum(enum.Enum):
    none = "none"
    missing = "missing"
    wrong = "wrong"


class PicklistStatusEnum(enum.Enum):
    pending = "pending"
    picked = "picked"
    cancelled = "cancelled"


class ActivityTypeEnum(enum.Enum):
    manifest_qc = "manifest_qc"
    picklist = "picklist"


class PackingOrder(db.Model):
    __tablename__ = "packing_orders"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    order_no = db.Column(db.String(100), nullable=False)
    barcode = db.Column(db.String(100), nullable=False, unique=True, index=True)
    channel = db.Column(db.String(100), nullable=False)
    manifest_no = db.Column(db.String(100), nullable=False, index=True)

    total_qty = db.Column(db.Integer, nullable=False, default=1)

    status = db.Column(db.String(50), nullable=False, default="pending")

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
        index=True,
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
        index=True,
    )

    packed_at = db.Column(db.DateTime(timezone=True), nullable=True)

    transporter_name = db.Column(db.String(255), nullable=True, index=True)
    is_transporter_picked = db.Column(
        db.Boolean, default=False, nullable=False, index=True
    )

    # Relationship
    items = db.relationship(
        "PackingOrderItem",
        back_populates="order",
        cascade="all, delete-orphan",
    )

    __table_args__ = (db.UniqueConstraint("barcode", name="uq_packing_orders_barcode"),)


class PackingOrderItem(db.Model):
    __tablename__ = "packing_order_items"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    packing_order_id = db.Column(
        db.BigInteger,
        db.ForeignKey("packing_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )
    image_issue = db.Column(
        db.Enum(ImageIssueEnum), default=ImageIssueEnum.none, nullable=False
    )

    # Relationships
    order = db.relationship("PackingOrder", back_populates="items")
    product = db.relationship("Product")


class PackingPicklist(db.Model):
    __tablename__ = "packing_picklists"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    # "Picklist No." from cell D2
    picklist_no = db.Column(db.String(100), nullable=False, unique=True, index=True)

    # "Picklist Qty" from cell I3
    total_qty = db.Column(db.Integer, nullable=False, default=0)

    status = db.Column(
        db.Enum(PicklistStatusEnum), default=PicklistStatusEnum.pending, nullable=False
    )

    created_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=False
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    # Relationship
    items = db.relationship(
        "PackingPicklistItem", back_populates="picklist", cascade="all, delete-orphan"
    )


class PackingPicklistItem(db.Model):
    __tablename__ = "packing_picklist_items"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    picklist_id = db.Column(
        db.BigInteger,
        db.ForeignKey("packing_picklists.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Reference to the existing Product table
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    # "Total" column from Excel
    total_qty = db.Column(db.Integer, nullable=False)

    # Track physical picking progress
    picked_qty = db.Column(db.Integer, nullable=False, default=0)

    status = db.Column(
        db.Enum(PicklistStatusEnum), default=PicklistStatusEnum.pending, nullable=False
    )
    label_missing_qty = db.Column(db.Integer, nullable=False, default=0)

    # Relationships
    picklist = db.relationship("PackingPicklist", back_populates="items")
    product = db.relationship("Product")


class WarehouseActivityLog(db.Model):
    __tablename__ = "warehouse_activity_logs"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    # Will hold manifest_no or picklist_id
    reference_id = db.Column(db.String(100), nullable=False, index=True)
    activity_type = db.Column(db.Enum(ActivityTypeEnum), nullable=False)

    start_time = db.Column(db.DateTime(timezone=True), nullable=True)
    last_action_at = db.Column(db.DateTime(timezone=True), nullable=True)
    end_time = db.Column(db.DateTime(timezone=True), nullable=True)

    # Total break seconds accumulated (e.g., auto-detected gaps > 10 mins)
    break_duration = db.Column(db.Integer, default=0, nullable=False)

    created_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=False
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )
