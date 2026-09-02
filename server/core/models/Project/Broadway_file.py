from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product
from core.models.Project.States import State

class BroadwayFile(db.Model):
    __tablename__ = "broadway_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Linking to your central ticket system
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)

    # File storage info — blob path stored relative to the container root
    # Storage path: broadway_files/ticket_<id>/uploaded_po/<filename>
    uploaded_po_url = db.Column(db.String(500), nullable=True)
    original_filename = db.Column(db.String(300), nullable=True)

    # Audit info
    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Output files
    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)

    # Approval Workflow
    is_dispatched_approved = db.Column(db.Boolean, default=False, nullable=True)
    dispatched_approved_at = db.Column(db.DateTime, nullable=True)
    dispatched_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approval_remarks = db.Column(db.String(500), nullable=True)

    # Courier Charges & OTP
    courier_charges = db.Column(db.Float, nullable=True)
    is_courier_charges_available = db.Column(db.Boolean, nullable=True)
    courier_charges_added_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    courier_charges_added_at = db.Column(db.DateTime, nullable=True)
    security_otp = db.Column(db.String(20), nullable=True)
    otp_generated_at = db.Column(db.DateTime, nullable=True)
    remaining_qty_remark = db.Column(db.String(1000), nullable=True)  # Reason for remaining unpacked qty at dispatch

    # Order and Shipping details
    order_number = db.Column(db.String(100), nullable=True)
    ship_address = db.Column(db.Text, nullable=True)
    ship_city = db.Column(db.String(200), nullable=True)
    ship_pincode = db.Column(db.String(10), nullable=True)
    ship_state_id = db.Column(db.Integer, db.ForeignKey(State.id), nullable=True)

    net_amount = db.Column(db.Float, nullable=True)
    gst_no = db.Column(db.String(50), nullable=True)

    # Vinculum Invoice (uploaded PDF for reconciliation)
    # Storage path: broadway_files/ticket_<id>/uploaded_vinculum/<filename>
    uploaded_vinculum_url = db.Column(db.String(500), nullable=True)
    uploaded_vinculum_filename = db.Column(db.String(300), nullable=True)

    # Extracted vinculum fields (for comparison against PO values above)
    vinculum_gst_no = db.Column(db.String(50), nullable=True)
    vinculum_order_no = db.Column(db.String(100), nullable=True)
    vinculum_net_amount = db.Column(db.Float, nullable=True)
    vinculum_ship_address = db.Column(db.Text, nullable=True)

    # Eway Bill (uploaded PDF for reconciliation)
    uploaded_eway_url = db.Column(db.String(500), nullable=True)
    uploaded_eway_filename = db.Column(db.String(300), nullable=True)
    
    eway_gst_no = db.Column(db.String(50), nullable=True)
    eway_net_amount = db.Column(db.Float, nullable=True)
    eway_pincode = db.Column(db.String(20), nullable=True)

    # Relationships
    ticket = db.relationship("Ticket", backref="broadway_files")
    user = db.relationship("User", foreign_keys=[uploaded_by])
    approver = db.relationship("User", foreign_keys=[dispatched_approved_by])
    courier_user = db.relationship("User", foreign_keys=[courier_charges_added_by])
    ship_state = db.relationship("State", foreign_keys=[ship_state_id])
    
    items = db.relationship(
        "BroadwayFileItem",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )

class BroadwayFileItem(db.Model):
    __tablename__ = "broadway_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    file_id = db.Column(db.Integer, db.ForeignKey("broadway_files.id"), nullable=False)

    ean_code = db.Column(db.String(50), nullable=True)
    
    # Map to internal product master
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    product = db.relationship("Product")

    # Extracted fields from PO
    qty = db.Column(db.Float, nullable=True)
    unit_rate = db.Column(db.Float, nullable=True)
    final_unit_price = db.Column(db.Float, nullable=True)
    igst_rate = db.Column(db.Float, nullable=True)
    hsn_code = db.Column(db.String(50), nullable=True)
