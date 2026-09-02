from core import db
from core.libs import helpers
from core.models.user.user import User


class SwiggyPOFile(db.Model):
    __tablename__ = "swiggy_po_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # ---------------- TICKET ----------------
    ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("tickets.project_id"),
        nullable=False,
        index=True
    )

    # ---------------- PO DETAILS ----------------
    po_number = db.Column(db.String(100), nullable=True, index=True)
    po_date = db.Column(db.Date, nullable=True)

    vendor_name = db.Column(db.String(300), nullable=True)

    total_amount = db.Column(db.Float, nullable=True)

    # ---------------- FILE DETAILS ----------------
    source_type = db.Column(
        db.String(20),
        nullable=False,
        default="excel"
    )  # excel/pdf

    original_filename = db.Column(db.String(300), nullable=True)

    file_url = db.Column(db.String(500), nullable=True)

    onedrive_id = db.Column(db.String(200), nullable=True)

    # ---------------- STATUS ----------------
    processing_status = db.Column(
        db.String(50),
        nullable=False,
        default="uploaded"
    )

    mapping_status = db.Column(
        db.String(50),
        nullable=False,
        default="pending"
    )

    is_dispatch_approved = db.Column(
        db.Boolean,
        default=False
    )

    approved_at = db.Column(db.DateTime, nullable=True)

    approved_by = db.Column(
        db.Integer,
        db.ForeignKey(User.id),
        nullable=True
    )

    approval_remarks = db.Column(db.String(500), nullable=True)

    is_courier_charge_available = db.Column(db.Boolean, default=False, nullable=True)
    courier_charges = db.Column(db.Float, nullable=True)
    courier_charges_added_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    courier_charges_added_at = db.Column(db.DateTime, nullable=True)
    security_otp = db.Column(db.String(10), nullable=True)
    otp_generated_at = db.Column(db.DateTime, nullable=True)

    # Remark explaining why some PO qty was not packed in cartons before dispatch
    remaining_qty_remark = db.Column(db.String(1000), nullable=True)

    # ---------------- GENERATED EXCEL ----------------
    generated_excel_url = db.Column(db.String(500), nullable=True)

    generated_excel_filename = db.Column(
        db.String(300),
        nullable=True
    )

    generated_excel_onedrive_id = db.Column(
        db.String(200),
        nullable=True
    )

    # ---------------- AUDIT ----------------
    uploaded_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now,
        nullable=False
    )

    uploaded_by = db.Column(
        db.Integer,
        db.ForeignKey(User.id),
        nullable=False
    )

    # ---------------- RELATIONSHIPS ----------------
    items = db.relationship(
        "SwiggyPOItem",
        backref="po_file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )

    uploader = db.relationship(
        "User",
        foreign_keys=[uploaded_by]
    )

    approver = db.relationship(
        "User",
        foreign_keys=[approved_by]
    )




class SwiggyPOItem(db.Model):
    __tablename__ = "swiggy_po_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # ---------------- FILE LINK ----------------
    file_id = db.Column(
        db.Integer,
        db.ForeignKey("swiggy_po_files.id"),
        nullable=False,
        index=True
    )

    # ---------------- SWIGGY DATA ----------------
    item_code = db.Column(
        db.String(100),
        nullable=True,
        index=True
    )

    product_description = db.Column(
        db.String(1000),
        nullable=True
    )

    hsn_code = db.Column(db.String(50), nullable=True)

    qty = db.Column(db.Integer, nullable=True)

    mrp = db.Column(db.Float, nullable=True)

    unit_base_cost = db.Column(db.Float, nullable=True)

    taxable_value = db.Column(db.Float, nullable=True)

    gst_percent = db.Column(db.Float, nullable=True)

    gst_amount = db.Column(db.Float, nullable=True)

    total_amount = db.Column(db.Float, nullable=True)

    # ---------------- SKU MAPPING ----------------
    sku_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id"),
        nullable=True,
        index=True
    )

    mapping_status = db.Column(
        db.String(50),
        nullable=False,
        default="pending"
    )
    # pending/mapped/unmapped/manual

    # ---------------- SHIP TO DETAILS ----------------



    ship_address = db.Column(db.Text, nullable=True)

    ship_city = db.Column(db.String(200), nullable=True)

    ship_state = db.Column(db.String(200), nullable=True)

    ship_state_id = db.Column(
    db.Integer,
    db.ForeignKey("states.id"),
    nullable=True
    )

    ship_pincode = db.Column(db.String(20), nullable=True)

    ship_phone = db.Column(db.String(20), nullable=True)

# ---------------- GST DETAILS ----------------

    gst_no = db.Column(db.String(50), nullable=True)

    delivered_to_gst_no = db.Column(
    db.String(50),
    nullable=True
    )

    swiggy_customer_code = db.Column(
        db.String(100),
        nullable=True
    )

# ---------------- RELATIONSHIP ----------------

    state = db.relationship("State")

    # ---------------- RAW EXTRACTION ----------------
    raw_extracted_data = db.Column(
        db.JSON,
        nullable=True
    )

    # ---------------- RELATIONSHIP ----------------
    product = db.relationship("Product")




