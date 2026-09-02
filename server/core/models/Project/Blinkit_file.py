from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 




class BlinkitFile(db.Model):
    __tablename__ = "blinkit_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)

    file_path = db.Column(db.String(500), nullable=False)
    original_filename = db.Column(db.String(300), nullable=True)

    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)
    generated_excel_onedrive_id = db.Column(db.String(200), nullable=True)

    # blink it ro file
    uploaded_pdf_url = db.Column(db.String(500), nullable=True)
    uploaded_pdf_filename = db.Column(db.String(300), nullable=True)
    uploaded_pdf_onedrive_id = db.Column(db.String(200), nullable=True)
    warehouse_name = db.Column(db.String(200), nullable=True)


    is_dispatched_approved = db.Column(db.Boolean, default=False, nullable=True)
    dispatched_approved_at = db.Column(db.DateTime, nullable=True)
    dispatched_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approval_remarks = db.Column(db.String(500), nullable=True)

    courier_charges = db.Column(db.Float, nullable=True)
    courier_charges_added_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    courier_charges_added_at = db.Column(db.DateTime, nullable=True)
    security_otp = db.Column(db.String(10), nullable=True)
    otp_generated_at = db.Column(db.DateTime, nullable=True)
    remaining_qty_remark = db.Column(db.String(1000), nullable=True)  # Reason for remaining unpacked qty at dispatch

    # relationship
    ticket = db.relationship("Ticket", backref="blinkit_files")
    user = db.relationship("User",foreign_keys=[uploaded_by])  # optional: if you want uploader info
    items = db.relationship(
        "BlinkitFileItem",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )
    approver = db.relationship("User", foreign_keys=[dispatched_approved_by])



class BlinkitFileItem(db.Model):
    __tablename__ = "blinkit_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    file_id = db.Column(db.Integer, db.ForeignKey("blinkit_files.id"), nullable=False)

    item_code = db.Column(db.String(100), nullable=False)

    # map to product
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    product = db.relationship("Product")

    # extracted fields
    qty = db.Column(db.Integer, nullable=True)
    mrp = db.Column(db.Float, nullable=True)
    barcode = db.Column(db.String(50), nullable=True)
    product_description = db.Column(db.String(500), nullable=True)
    unit_cost = db.Column(db.Float, nullable=True)  # optional field

    ro_number = db.Column(db.String(100), nullable=True)
    ship_address = db.Column(db.Text, nullable=True)
    ship_city = db.Column(db.String(200), nullable=True)
    ship_pincode = db.Column(db.String(10), nullable=True)
    ship_phone = db.Column(db.String(20), nullable=True)
    ship_state = db.Column(db.String(100), nullable=True)
    blinkit_customer_code = db.Column(db.String(100), nullable=True)
    net_amount = db.Column(db.Float, nullable=True)
    gst_no = db.Column(db.String(50), nullable=True)
    delivered_to_gst_no = db.Column(db.String(50), nullable=True)
    

 
    
