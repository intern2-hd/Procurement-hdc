from core import db
from core.libs import helpers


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
    payment_due_date = db.Column(db.Date, nullable=False, index=True)
    status = db.Column(
        db.String(20), nullable=False, default="Pending", index=True
    )
    invoice_file_name = db.Column(db.String(500), nullable=False)
    invoice_file_path = db.Column(db.String(1200), nullable=False)
    invoice_file_storage = db.Column(db.String(20), nullable=False, default="local")
    uploaded_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    paid_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    paid_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    uploader = db.relationship("User", foreign_keys=[uploaded_by], lazy="joined")
    payer = db.relationship("User", foreign_keys=[paid_by], lazy="joined")

    def to_dict(self):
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
            "payment_due_date": self.payment_due_date.isoformat() if self.payment_due_date else None,
            "status": self.status,
            "invoice_file_name": self.invoice_file_name,
            "invoice_file_url": f"/procurement/service-invoice/{self.id}/file",
            "invoice_file_storage": self.invoice_file_storage,
            "uploaded_by": self.uploaded_by,
            "uploaded_by_name": (
                self.uploader.name or self.uploader.email if self.uploader else None
            ),
            "paid_by": self.paid_by,
            "paid_by_name": self.payer.name or self.payer.email if self.payer else None,
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
