from core import db
from core.libs import helpers


class OpenPurchaseOrder(db.Model):
    __tablename__ = "OpenPurchaseOrder"

    # composite Primary key  oderNumder . itemname

    order_number = db.Column(db.String(100), primary_key=True, nullable=False)
    item_name = db.Column(db.String(100), primary_key=True, nullable=False)

    date = db.Column(db.Date, nullable=False, index=True)
    party_name = db.Column(db.String(255), nullable=False)
    ordered_quantity = db.Column(db.Integer, nullable=False)
    balance_quantity = db.Column(db.Integer, nullable=False)
    rate = db.Column(db.Float, nullable=True)

    value = db.Column(db.Float, nullable=True)
    due_on = db.Column(db.Date, nullable=True)
    revised_due_on = db.Column(db.Date, nullable=True)
    overdue = db.Column(db.String(50), nullable=True)
    is_open = db.Column(db.Boolean, default=True, nullable=False)

    actionable_date = db.Column(db.Date, nullable=True)

    remarks = db.relationship(
        "PurchaseOrderRemarks",
        backref="open_purchase_order",
        lazy=True,
        primaryjoin="and_(OpenPurchaseOrder.order_number==PurchaseOrderRemarks.order_number, "
        "OpenPurchaseOrder.item_name==PurchaseOrderRemarks.item_name)",
        foreign_keys="[PurchaseOrderRemarks.order_number, PurchaseOrderRemarks.item_name]",
        cascade="all, delete-orphan",
    )

    def __repr__(self):
        return f"<OpenPurchaseOrder(order={self.order_number}, item={self.item_name})>"

    @classmethod
    def get_all(cls):
        """retrives the OpenPurchaseOrder all"""
        return cls.query.all()

    @classmethod
    def get_by_order_number_and_item_name(cls, order_number, item_name):
        """Retrieves the OpenPurchaseOrder by order number and item name."""
        return cls.query.filter(
            cls.order_number == order_number, cls.item_name == item_name
        ).first()


class PurchaseOrderRemarks(db.Model):
    __tablename__ = "purchase_order_remarks"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    order_number = db.Column(db.String(100), nullable=False)
    item_name = db.Column(db.String(100), nullable=False)
    remark = db.Column(db.String(255), nullable=False)
    created_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=True,
    )

    __table_args__ = (
        db.ForeignKeyConstraint(
            [
                "order_number",
                "item_name",
            ],
            ["OpenPurchaseOrder.order_number", "OpenPurchaseOrder.item_name"],
            ondelete="CASCADE",
        ),
    )

    def __repr__(self):
        return f"<PurchaseOrderRemarks(order={self.order_number}, item={self.item_name}, remark={self.remark})>"

    @classmethod
    def create(cls, order_number, item_name, remark):
        """Create a new PurchaseOrderRemarks record."""
        purchase_order_remarks = cls(
            order_number=order_number, item_name=item_name, remark=remark
        )
        db.session.add(purchase_order_remarks)
        db.session.commit()
        return purchase_order_remarks


class PODueDateHistory(db.Model):
    __tablename__ = "po_due_date_history"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    order_number = db.Column(db.String(100), nullable=False, index=True)
    mr_id = db.Column(db.Integer, db.ForeignKey("mr.id"), nullable=True, index=True)
    previous_due_date = db.Column(db.Date, nullable=True)
    revised_due_date = db.Column(db.Date, nullable=False)
    changed_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    tally_confirmed = db.Column(db.Boolean, default=True, nullable=False)
    remarks = db.Column(db.String(500), nullable=True)
    created_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        nullable=False,
    )

    user = db.relationship("User", foreign_keys=[changed_by], lazy="joined")

    def __repr__(self):
        return f"<PODueDateHistory(order={self.order_number}, revised={self.revised_due_date})>"

    def to_dict(self):
        return {
            "id": self.id,
            "order_number": self.order_number,
            "mr_id": self.mr_id,
            "previous_due_date": (
                self.previous_due_date.strftime("%Y-%m-%d")
                if self.previous_due_date
                else None
            ),
            "revised_due_date": (
                self.revised_due_date.strftime("%Y-%m-%d")
                if self.revised_due_date
                else None
            ),
            "changed_by": self.changed_by,
            "changed_by_name": self.user.name if self.user else None,
            "changed_by_email": self.user.email if self.user else None,
            "tally_confirmed": self.tally_confirmed,
            "remarks": self.remarks,
            "created_at": (
                self.created_at.strftime("%Y-%m-%d %H:%M:%S")
                if self.created_at
                else None
            ),
        }
