from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product

class HamleysFile(db.Model):
    __tablename__ = "hamleys_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Linking to your central ticket system
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)

    # File storage info
    file_path = db.Column(db.String(500), nullable=False)
    original_filename = db.Column(db.String(300), nullable=True)

    # Audit info
    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Output files (e.g., standardized Excel for dispatch)
    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)
    generated_excel_onedrive_id = db.Column(db.String(200), nullable=True)

    # Original Source PDF/Image
    uploaded_pdf_url = db.Column(db.String(500), nullable=True)
    uploaded_pdf_filename = db.Column(db.String(300), nullable=True)
    uploaded_pdf_onedrive_id = db.Column(db.String(200), nullable=True)

    # Approval Workflow
    is_dispatched_approved = db.Column(db.Boolean, default=False, nullable=True)
    dispatched_approved_at = db.Column(db.DateTime, nullable=True)
    dispatched_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approval_remarks = db.Column(db.String(500), nullable=True)

    # Courier Charges & OTP
    courier_charges = db.Column(db.Float, nullable=True)
    is_courier_charge_available = db.Column(db.Boolean, nullable=True)  # True = available, False = not available
    courier_charges_added_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    courier_charges_added_at = db.Column(db.DateTime, nullable=True)
    security_otp = db.Column(db.String(20), nullable=True)
    otp_generated_at = db.Column(db.DateTime, nullable=True)
    remaining_qty_remark = db.Column(db.String(1000), nullable=True)  # Reason for remaining unpacked qty at dispatch
    total_qty = db.Column(db.Integer, nullable=True)
    charge_per_qty = db.Column(db.Float, nullable=True)

    # Relationships
    ticket = db.relationship("Ticket", backref="hamleys_files")
    user = db.relationship("User", foreign_keys=[uploaded_by])
    approver = db.relationship("User", foreign_keys=[dispatched_approved_by])
    courier_user = db.relationship("User", foreign_keys=[courier_charges_added_by])
    
    items = db.relationship(
        "HamleysFileItem",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )


class HamleysFileItem(db.Model):
    __tablename__ = "hamleys_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    file_id = db.Column(db.Integer, db.ForeignKey("hamleys_files.id"), nullable=False)

    # Hamleys specific identifiers (Article No / EAN)
    article_no = db.Column(db.String(100), nullable=True)
    ean_code = db.Column(db.String(50), nullable=True)

    # Map to internal product master
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    product = db.relationship("Product")

    # Extracted fields from PO
    qty = db.Column(db.Float, nullable=True)
    mrp = db.Column(db.Float, nullable=True)
    unit_rate = db.Column(db.Float, nullable=True)
    product_description = db.Column(db.String(500), nullable=True)

    # Hamleys specific Order/Store Info
    external_order_number = db.Column(db.String(100), nullable=True)
    store_name = db.Column(db.String(200), nullable=True)
    store_code = db.Column(db.String(100), nullable=True)
    
    # Shipping & Tax Details
    ship_address = db.Column(db.Text, nullable=True)
    ship_city = db.Column(db.String(200), nullable=True)
    ship_pincode = db.Column(db.String(10), nullable=True)
    ship_state = db.Column(db.String(100), nullable=True)
    
    net_amount = db.Column(db.Float, nullable=True)
    tax_amount = db.Column(db.Float, nullable=True)
    gst_no = db.Column(db.String(50), nullable=True) 

    final_unit_price = db.Column(db.Float, nullable=True)
    igst_rate = db.Column(db.Float, nullable=True)

    # Courier charge allocation per item
    allocated_courier_charge = db.Column(db.Float, nullable=True)
