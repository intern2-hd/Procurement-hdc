from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product


class AmazonFBAFile(db.Model):
    __tablename__ = "amazon_fba_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("tickets.project_id"),
        nullable=False
    )

    file_path = db.Column(db.String(500), nullable=False)
    original_filename = db.Column(db.String(300), nullable=True)

    uploaded_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        nullable=False
    )
    uploaded_by = db.Column(
        db.Integer,
        db.ForeignKey(User.id),
        nullable=False
    )

    # Generated / processed outputs
    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)
    generated_excel_onedrive_id = db.Column(db.String(200), nullable=True)

    # Optional uploaded documents
    uploaded_pdf_url = db.Column(db.String(500), nullable=True)
    uploaded_pdf_filename = db.Column(db.String(300), nullable=True)
    uploaded_pdf_onedrive_id = db.Column(db.String(200), nullable=True)

    # Amazon-specific metadata
    fba_shipment_id = db.Column(db.String(100), nullable=True)
    total_skus = db.Column(db.Integer, nullable=True)
    total_units = db.Column(db.Integer, nullable=True)

    # FBA Box / Delivery Box Details PDF
    fba_box_pdf_url = db.Column(db.String(500), nullable=True)
    fba_box_pdf_filename = db.Column(db.String(300), nullable=True)
    fba_box_pdf_onedrive_id = db.Column(db.String(200), nullable=True)


    # FBA Label PDF
    fba_label_pdf_url = db.Column(db.String(500), nullable=True)
    fba_label_pdf_filename = db.Column(db.String(300), nullable=True)
    fba_label_pdf_onedrive_id = db.Column(db.String(200), nullable=True)


    # Security Gate Pipeline fields
    is_dispatch_approved = db.Column(db.Boolean, default=False, nullable=True)
    approved_at = db.Column(db.DateTime, nullable=True)
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approval_remarks = db.Column(db.String(500), nullable=True)
    
    is_courier_charge_available = db.Column(db.Boolean, default=False, nullable=True)
    courier_charges = db.Column(db.Float, nullable=True)
    courier_charges_added_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    courier_charges_added_at = db.Column(db.DateTime, nullable=True)
    
    security_otp = db.Column(db.String(10), nullable=True)
    otp_generated_at = db.Column(db.DateTime, nullable=True)
    remaining_qty_remark = db.Column(db.String(1000), nullable=True)  # Reason for remaining unpacked qty at dispatch


    # Relationships
    ticket = db.relationship("Ticket", backref="amazon_fba_files")
    user = db.relationship("User", foreign_keys=[uploaded_by])
    items = db.relationship(
        "AmazonFBAFileItem",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )




class AmazonFBAFileItem(db.Model):
    __tablename__ = "amazon_fba_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    file_id = db.Column(
        db.Integer,
        db.ForeignKey("amazon_fba_files.id"),
        nullable=False
    )

    # Amazon identifiers
    sku = db.Column(db.String(100), nullable=False)
    fnsku = db.Column(db.String(100), nullable=True)
    asin = db.Column(db.String(20), nullable=True)

    # Map to internal product
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    product = db.relationship("Product")

    # Quantities
    shipped_qty = db.Column(db.Integer, nullable=True)
   

    # Pricing
    cogs = db.Column(db.Float, nullable=True)
    unit_cost = db.Column(db.Float, nullable=True)
    net_amount = db.Column(db.Float, nullable=True)

    # Shipment / carton details
    box_id = db.Column(db.String(100), nullable=True)
    carton_count = db.Column(db.Integer, nullable=True)
    weight = db.Column(db.Float, nullable=True)

    # Status tracking
    item_status = db.Column(
        db.String(50),
        nullable=True
    )  # SHIPPED / RECEIVED / MISSING / DAMAGED

    # Extra metadata
    product_description = db.Column(db.String(500), nullable=True)
    barcode = db.Column(db.String(50), nullable=True)

    external_order_number = db.Column(db.String(100), nullable=True)
    ship_address = db.Column(db.Text, nullable=True)
    ship_city = db.Column(db.String(200), nullable=True)
    ship_pincode = db.Column(db.String(10), nullable=True)
    ship_phone = db.Column(db.String(20), nullable=True)
    ship_state = db.Column(db.String(100), nullable=True)
    gst_no = db.Column(db.String(50), nullable=True)
    amzon_customer_code = db.Column(db.String(100), nullable=True)




    

   
