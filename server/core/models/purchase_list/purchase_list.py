import enum
import uuid
from core import db
from core.libs import helpers
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_type import MRType
from core.models.user.user import User
from core.models.product.product import Product


class PurchaseListStatusEnum(enum.Enum):
    PENDING = "Pending"
    APPROVED = "Approved"
    SHOPPING = "Shopping"
    COMPLETED = "Completed"


class PurchaseListTransactionStatusEnum(enum.Enum):
    PENDING_REVIEW = "PENDING_REVIEW"
    REVIEWED = "REVIEWED"
    INWARDED = "INWARDED"
    PR_RAISED = "PR_RAISED"


class ProvisionalVendor(db.Model):
    __tablename__ = "provisional_vendors"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    name = db.Column(db.String(255), nullable=False)
    shop_name = db.Column(db.String(255), nullable=True)
    phone_number = db.Column(db.String(100), nullable=True)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now_datetime)


class PurchaseList(db.Model):
    __tablename__ = "purchase_lists"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    type_id = db.Column(db.Integer, db.ForeignKey(MRType.id), nullable=False)
    reason_id = db.Column(db.Integer, db.ForeignKey(MRReason.id), nullable=False)
    location_id = db.Column(db.Integer, db.ForeignKey(MRLocation.id), nullable=False)
    department_id = db.Column(
        db.Integer, db.ForeignKey(MRDepartment.id), nullable=False
    )
    title = db.Column(db.String(255), nullable=True)
    deadline = db.Column(db.Date, nullable=True)
    remarks = db.Column(db.Text, nullable=True)
    status = db.Column(
        db.Enum(PurchaseListStatusEnum),
        default=PurchaseListStatusEnum.PENDING,
        nullable=False,
    )

    created_by_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    approved_by_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approved_at = db.Column(db.DateTime(), nullable=True)

    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now_datetime)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now_datetime,
        onupdate=helpers.get_ist_now_datetime,
    )

    # Relationships
    type = db.relationship("MRType")
    reason = db.relationship("MRReason")
    location = db.relationship("MRLocation")
    department = db.relationship("MRDepartment")
    created_by = db.relationship("User", foreign_keys=[created_by_id])
    approved_by = db.relationship("User", foreign_keys=[approved_by_id])
    items = db.relationship(
        "PurchaseListItem", back_populates="purchase_list", cascade="all, delete-orphan"
    )


class PurchaseListItem(db.Model):
    __tablename__ = "purchase_list_items"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    purchase_list_id = db.Column(
        db.Integer,
        db.ForeignKey("purchase_lists.id", ondelete="CASCADE"),
        nullable=False,
    )
    product_id = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=False)
    requested_qty = db.Column(db.Float, nullable=False)
    purchased_qty = db.Column(db.Float, default=0.0)

    purchase_list = db.relationship("PurchaseList", back_populates="items")
    product = db.relationship("Product")


class PurchaseListAccessToken(db.Model):
    __tablename__ = "purchase_list_access_tokens"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    purchase_list_id = db.Column(
        db.Integer,
        db.ForeignKey("purchase_lists.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    token = db.Column(
        db.String(100), default=lambda: str(uuid.uuid4()), unique=True, nullable=False
    )
    expires_at = db.Column(db.DateTime(), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now_datetime)


class PurchaseListTransaction(db.Model):
    __tablename__ = "purchase_list_transactions"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    purchase_list_id = db.Column(
        db.Integer,
        db.ForeignKey("purchase_lists.id", ondelete="CASCADE"),
        nullable=False,
    )

    # Polymorphic-ish vendor link
    vendor_id = db.Column(
        db.Integer, nullable=False
    )  # Can be User.id (if role 6) OR ProvisionalVendor.id
    is_provisional_vendor = db.Column(db.Boolean, default=False, nullable=False)

    transaction_date = db.Column(db.DateTime(), default=helpers.get_ist_now_datetime)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now_datetime)

    status = db.Column(
        db.Enum(PurchaseListTransactionStatusEnum),
        default=PurchaseListTransactionStatusEnum.PENDING_REVIEW,
        nullable=False,
    )
    pr_id = db.Column(
        db.Integer, db.ForeignKey("pr.id", ondelete="SET NULL"), nullable=True
    )

    purchase_list = db.relationship("PurchaseList", backref="transactions")
    purchase_requisition = db.relationship("PR", backref="shopping_transactions")

    details = db.relationship(
        "PurchaseListTransactionItem",
        back_populates="transaction",
        cascade="all, delete-orphan",
    )


class PurchaseListTransactionItem(db.Model):
    __tablename__ = "purchase_list_transaction_items"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    transaction_id = db.Column(
        db.Integer,
        db.ForeignKey("purchase_list_transactions.id", ondelete="CASCADE"),
        nullable=False,
    )
    purchase_list_item_id = db.Column(
        db.Integer,
        db.ForeignKey("purchase_list_items.id", ondelete="CASCADE"),
        nullable=False,
    )

    qty = db.Column(db.Float, nullable=False)
    rate = db.Column(db.Float, nullable=False)
    vendor_uom = db.Column(db.String(100), nullable=True)  # e.g. "grams"

    conversion_factor = db.Column(db.Float, default=1.0, nullable=True)
    base_qty = db.Column(db.Float, nullable=True)
    base_rate = db.Column(db.Float, nullable=True)

    transaction = db.relationship("PurchaseListTransaction", back_populates="details")
    purchase_list_item = db.relationship("PurchaseListItem")
