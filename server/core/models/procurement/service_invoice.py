from core import db
from core.libs import helpers
from core.models.user.user import User


class ServiceInvoice(db.Model):
    __tablename__ = "service_invoices"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    invoice_number = db.Column(db.String(150), nullable=True, index=True)
    bill_to_name = db.Column(db.String(255), nullable=True)
    billing_address = db.Column(db.Text, nullable=True)
    sold_by = db.Column(db.String(255), nullable=True)
    seller_address = db.Column(db.Text, nullable=True)
    payment_transaction_id = db.Column(db.String(255), nullable=True, index=True)
    vendor_name = db.Column(db.String(255), nullable=True)
    purchase_order_number = db.Column(db.String(100), nullable=True, index=True)
    invoice_date = db.Column(db.Date, nullable=True, index=True)
    invoice_time = db.Column(db.Time, nullable=True)
    invoice_value = db.Column(db.Numeric(15, 2), nullable=True)
    payment_mode = db.Column(db.String(100), nullable=True)
    purchase_booking_due_date = db.Column(db.Date, nullable=False, index=True)
    purchase_booking_voucher_number = db.Column(db.String(255), nullable=True)
    status = db.Column(
        db.String(20), nullable=False, default="Pending", index=True
    )
    invoice_file_name = db.Column(db.String(500), nullable=False)
    invoice_file_path = db.Column(db.String(1200), nullable=False)
    invoice_file_storage = db.Column(db.String(20), nullable=False, default="local")
    uploaded_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    assigned_to = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    purchase_booked_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    purchase_booked_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    uploader = db.relationship("User", foreign_keys=[uploaded_by], lazy="joined")
    assignee = db.relationship("User", foreign_keys=[assigned_to], lazy="joined")
    purchase_booker = db.relationship(
        "User", foreign_keys=[purchase_booked_by], lazy="joined"
    )
    messages = db.relationship(
        "ServiceInvoiceMessage",
        back_populates="invoice",
        cascade="all, delete-orphan",
        order_by="ServiceInvoiceMessage.created_at",
    )

    def to_dict(self):
        is_purchase_booked = (
            self.status == "Done" and bool(self.purchase_booking_voucher_number)
        )
        return {
            "id": self.id,
            "invoice_number": self.invoice_number,
            "bill_to_name": self.bill_to_name,
            "billing_address": self.billing_address,
            "sold_by": self.sold_by,
            "seller_address": self.seller_address,
            "payment_transaction_id": self.payment_transaction_id,
            "vendor_name": self.vendor_name,
            "purchase_order_number": self.purchase_order_number,
            "invoice_date": self.invoice_date.isoformat() if self.invoice_date else None,
            "invoice_time": self.invoice_time.strftime("%H:%M:%S") if self.invoice_time else None,
            "invoice_value": float(self.invoice_value) if self.invoice_value is not None else None,
            "payment_mode": self.payment_mode,
            "purchase_booking_due_date": (
                self.purchase_booking_due_date.isoformat()
                if self.purchase_booking_due_date
                else None
            ),
            "purchase_booking_voucher_number": self.purchase_booking_voucher_number,
            "status": "Done" if is_purchase_booked else "Pending",
            "invoice_file_name": self.invoice_file_name,
            "invoice_file_url": f"/procurement/service-invoice/{self.id}/file",
            "invoice_file_storage": self.invoice_file_storage,
            "uploaded_by": self.uploaded_by,
            "uploaded_by_name": (
                self.uploader.name or self.uploader.email if self.uploader else None
            ),
            "assigned_to": self.assigned_to,
            "assigned_to_name": (
                self.assignee.name or self.assignee.email if self.assignee else None
            ),
            "assigned_to_email": self.assignee.email if self.assignee else None,
            "purchase_booked_by": (
                self.purchase_booked_by if is_purchase_booked else None
            ),
            "purchase_booked_by_name": (
                self.purchase_booker.name or self.purchase_booker.email
                if is_purchase_booked and self.purchase_booker
                else None
            ),
            "purchase_booked_at": (
                self.purchase_booked_at.isoformat()
                if is_purchase_booked and self.purchase_booked_at
                else None
            ),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class ServiceInvoiceMessage(db.Model):
    __tablename__ = "service_invoice_messages"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    invoice_id = db.Column(
        db.Integer,
        db.ForeignKey("service_invoices.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    message = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)

    invoice = db.relationship("ServiceInvoice", back_populates="messages")
    user = db.relationship("User", foreign_keys=[user_id], lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "invoice_id": self.invoice_id,
            "user_id": self.user_id,
            "user_name": (
                (self.user.name or self.user.email) if self.user else None
            ),
            "user_email": self.user.email if self.user else None,
            "message": self.message,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
