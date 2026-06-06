from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 
from datetime import datetime

class ExportOrderFile(db.Model):
    __tablename__ = "export_order_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)
    
    # Invoice Metadata
    external_order_number = db.Column(db.String(100), nullable=True) # e.g., PI-001
    invoice_date = db.Column(db.DateTime(), nullable=True)
    currency = db.Column(db.String(10), default="USD")
    courier_charges = db.Column(db.Float, nullable=True)
    
    # Consignee / Buyer (BILLING ADDRESS)
    buyer_name = db.Column(db.String(300))
    bill_address = db.Column(db.Text)
    bill_city = db.Column(db.String(100))
    bill_state = db.Column(db.String(100))
    bill_pincode = db.Column(db.String(20))
    bill_country = db.Column(db.String(100))
    bill_phone = db.Column(db.String(50))
    bill_email = db.Column(db.String(150))
    bill_tax_id = db.Column(db.String(100)) # e.g., VAT or GST number

    # DELIVERY ADDRESS (SHIPPING ADDRESS)
    ship_name = db.Column(db.String(300))
    ship_address = db.Column(db.Text)
    ship_city = db.Column(db.String(100))
    ship_state = db.Column(db.String(100))
    ship_pincode = db.Column(db.String(20))
    ship_country = db.Column(db.String(100))
    ship_phone = db.Column(db.String(50))

    # File & Tracking
    file_path_url = db.Column(db.String(500), nullable=True)
    file_name = db.Column(db.String(300), nullable=True)

    # New Commercial/Audit Fields
    commercial_invoice_number = db.Column(db.String(100), nullable=True)
    total_packages = db.Column(db.Integer, nullable=True)
    total_weight = db.Column(db.Float, nullable=True)
    csb_type = db.Column(db.String(50), nullable=True)
    fedex_ewaybill_no = db.Column(db.String(100), nullable=True)
    commercial_invoice_pdf_url = db.Column(db.String(500), nullable=True)
    exchange_rate = db.Column(db.Float, nullable=True)

    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id))

    # genrated excel for export order
    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)

    # Generated PI PDF fields
    generated_pdf_file_path = db.Column(db.String(500), nullable=True)
    pdf_generated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    pdf_generated_at = db.Column(db.DateTime(), nullable=True)

    # Relationships
    ticket = db.relationship("Ticket", backref="export_files")
    items = db.relationship("ExportOrderFileItem", backref="export_file", cascade="all, delete-orphan")


    @classmethod
    def generate_Export_ext_no(cls):
        now = datetime.now()
        year = now.year
        if now.month >= 4:
           fy = f"{str(year)[-2:]}-{str(year+1)[-2:]}"
        else:
           fy = f"{str(year-1)[-2:]}-{str(year)[-2:]}"
           
        prefix = f"EXP/{fy}/"

        # 2. Find the last record with this prefix to determine the sequence
        last_item = cls.query.filter(
        cls.external_order_number.like(f"{prefix}%")
    ).order_by(cls.id.desc()).first()
        
        if last_item and last_item.external_order_number:
            try:
                # Split by '/' and take the last part (e.g., '0017')
                last_num_str = last_item.external_order_number.split('/')[-1]
                new_num = int(last_num_str) + 1
            except (ValueError, IndexError):
                new_num = 1 # Fallback if parsing fails
        else:
            new_num = 1
        
        # 3. Format with leading zeros (e.g., 17 becomes 0017)
    # Using :04d ensures it is at least 4 digits long
        return f"{prefix}{new_num:04d}"
        
            


class ExportOrderFileItem(db.Model):
    __tablename__ = "export_order_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    export_file_id = db.Column(db.Integer, db.ForeignKey("export_order_files.id"), nullable=False)

    # Product Mapping
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    item_code = db.Column(db.String(100)) # Internal or Buyer code
    hsn_code = db.Column(db.String(50))   # Crucial for Exports
    
    # Line Item Details
    product_description = db.Column(db.String(500))
    qty = db.Column(db.Integer, default=0)
    rate = db.Column(db.Float, default=0.0) # Price per unit
    mrp = db.Column(db.Float, nullable=True) # Retail price if applicable
    amount = db.Column(db.Float) # Total for this line (qty * rate)
    courier_charges = db.Column(db.Float, default=0.0) # If applicable

    product = db.relationship("Product")

    

       
       
   