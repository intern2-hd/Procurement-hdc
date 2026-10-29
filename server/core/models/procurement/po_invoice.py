from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.procurement.gate_entry_point import GateEntry


class PoInvoice(db.Model):
    __tablename__ = "po_invoice"
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    order_number = db.Column(db.String(100), nullable=False, index=True)

    file_name = db.Column(db.String(1000), nullable=False)  # Original uploaded name
    file_url = db.Column(db.Text, nullable=False)  # Public/view link
    download_url = db.Column(db.Text, nullable=False)  # Direct download link

    grn_number = db.Column(db.String(200), nullable=True)  # Manual GRN Number
    grn_date = db.Column(db.Date, nullable=True)  # GRN Created Date

    purchase_booking_number = db.Column(db.String(200), nullable=True)
    purchase_booking_date = db.Column(db.Date, nullable=True)

    remarks = db.Column(db.Text, nullable=True)

    created_at = db.Column(
        db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=False
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    invoice_uploaded_by = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True, index=True
    )
    grn_uploaded_by = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True, index=True
    )
    purchase_booking_uploaded_by = db.Column(
        db.Integer, db.ForeignKey("users.id"), nullable=True, index=True
    )


    is_challan = db.Column(db.Boolean, default=False, nullable=True)

    gate_entry_id = db.Column(db.Integer, db.ForeignKey("gate_entries.id"),nullable=True)

    document_type = db.Column(db.String(20), nullable=True)



    gate_entry = db.relationship("GateEntry",backref="po_invoices")

    debit_note_number = db.Column(db.String(100), nullable=True)
    debit_note_date = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=True)

    extra_charges = db.Column(db.Numeric(12, 2), nullable=True)
    extra_charges_remarks = db.Column(db.Text, nullable=True)


    # new  back Refernce to the Users table

    invoice_uploader = db.relationship(
        "User", foreign_keys=[invoice_uploaded_by], backref="invoices_uploaded"
    )

    grn_uploader = db.relationship(
        "User", foreign_keys=[grn_uploaded_by], backref="grns_uploaded"
    )
    purchase_booking_uploader = db.relationship(
        "User",
        foreign_keys=[purchase_booking_uploaded_by],
        backref="purchase_bookings_uploaded",
    )

    # Relationship back to PO (if you already have OpenPurchaseOrder model)

    @classmethod
    def get_by_order_number(cls, order_number):
        return cls.query.filter_by(order_number=order_number).all()

    @classmethod
    def get_by_id(cls, id):
        return cls.query.filter_by(id=id).first()
    
