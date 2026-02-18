import enum
from core import db
from core.libs import helpers


class ImageIssueEnum(enum.Enum):
    none = "none"
    missing = "missing"
    wrong = "wrong"


class PackingOrder(db.Model):
    __tablename__ = "packing_orders"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)

    order_no = db.Column(db.String(100), nullable=False)
    barcode = db.Column(db.String(100), nullable=False, unique=True, index=True)
    channel = db.Column(db.String(100), nullable=False)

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
