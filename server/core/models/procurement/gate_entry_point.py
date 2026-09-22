from core import db
from core.libs import helpers
from core.models.user.user import User


class GateEntry(db.Model):
    __tablename__ = "gate_entries"

    # Primary Key
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    is_inward = db.Column(db.Boolean, default=True, nullable=False)
    location = db.Column(db.String(100), nullable=False, default="Ahmedabad")
    # Core gate entry fields
    gate_entry_no = db.Column(
        db.String(20), nullable=False
    )  # Manual sequence number (ex: 1000, 1001...)
    vendor_name = db.Column(db.String(255), nullable=True)

    # OLD vendor_name renamed → parcel_name
    parcel_name = db.Column(
        db.String(255), nullable=False
    )  # Vendor delivering the goods
    no_of_packets = db.Column(db.Integer, nullable=False)  # Number of packets received
    bill_no = db.Column(db.String(100), nullable=True)  # Bill number from vendor
    po_number = db.Column(
        db.String(100), nullable=True
    )  # PO number (optional link to PR process)
    skus = db.Column(db.Text, nullable=True)
    # Name on the parcel

    owner = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    process_type = db.Column(
        db.String(50), nullable=True
    )  # document / free_sample / purchase_goods / job_work
    document_remarks = db.Column(db.Text, nullable=True)  # replacing document_no
    remarks = db.Column(db.Text, nullable=True)  # Store later: JSON list of SKUs

    # Status & workflow
    status = db.Column(db.String(50), default="received", nullable=False)

    grn_number = db.Column(db.String(200), nullable=True)

    purchase_booking_number = db.Column(db.String(200), nullable=True)

    # 🆕 NEW: Material type classification for workflows
    material_type = db.Column(db.String(100), nullable=True)
    is_received_by_owner = db.Column(db.Boolean, default=False, nullable=True)
    is_received_by_owner_at = db.Column(db.DateTime, nullable=True)

    # 🆕 NEW: Integration with Provisional Vendors & Purchase Lists
    is_provisional_vendor = db.Column(db.Boolean, default=False, nullable=True)
    provisional_vendor_id = db.Column(
        db.Integer, nullable=True
    )  # Links to provisional_vendors.id
    purchase_list_id = db.Column(
        db.Integer, nullable=True
    )  # Links to purchase_lists.id

    # 🆕 NEW: Stores the list of verified items (JSON) for identification stage
    identified_items = db.Column(db.JSON, nullable=True)

    # Audit fields
    in_time = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    is_physical_invoice_checked = db.Column(db.Boolean, default=False, nullable=True)
    physical_invoice_checked_at = db.Column(db.DateTime, nullable=True)
    physical_invoice_checked_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True
    )

    is_grn_required = db.Column(db.Boolean, default=False, nullable=True)
    is_grn_required_checked_at = db.Column(db.DateTime, nullable=True)
    is_grn_checked_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    challan_uploaded_at = db.Column(db.DateTime, nullable=True)

    grn_done_at = db.Column(db.DateTime, nullable=True)

    invoice_received_at = db.Column(db.DateTime, nullable=True)

    purchase_booking_done_at = db.Column(db.DateTime, nullable=True)

    closed_at = db.Column(db.DateTime, nullable=True)

    invoice_received = db.Column(db.Boolean, default=False, nullable=True)

    is_challan_flow = db.Column(db.Boolean, default=False, nullable=True)

    is_qc_required = db.Column(db.Boolean, default=True)

    qc_completed = db.Column(db.Boolean, default=False)

    po_number_added_at = db.Column(db.DateTime, nullable=True)

    total_grn_qty = db.Column(db.Float, default=0.0, nullable=True)

    # Relationships
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])
    invoice_checker = db.relationship(
        "User", foreign_keys=[physical_invoice_checked_by]
    )

    def __repr__(self):
        return f"<GateEntry {self.id} | Gate Entry No: {self.gate_entry_no}>"
