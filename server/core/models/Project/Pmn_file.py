from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 
from datetime import datetime


class PmnFile(db.Model):
    __tablename__ = "pmn_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)

    file_path = db.Column(db.String(500), nullable=False)
    original_filename = db.Column(db.String(300), nullable=True)

    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)
    generated_excel_onedrive_id = db.Column(db.String(200), nullable=True)

    remarks = db.Column(db.String(1000),nullable=True)

    deadline = db.Column(db.DateTime(), default=helpers.get_ist_now,nullable=False)
    external_no = db.Column(db.String(100), nullable=True) # e.g. Customer Ref or Bill No

    # Approval Fields
    is_approved = db.Column(db.Boolean, default=False, nullable=True)
    approved_at = db.Column(db.DateTime,default=helpers.get_ist_now, nullable=True)
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    # Relationships
    # Note: changed backref to pmn_files to avoid conflict with Blinkit model
    ticket = db.relationship("Ticket", backref="pmn_files")
    user = db.relationship("User", foreign_keys=[uploaded_by])
    items = db.relationship(
        "PmnFileItem",
        backref="pmn_file",
        cascade="all, delete-orphan",
        lazy="dynamic"



    )

    @classmethod
    def generate_next_external_no(cls):
        # 1. Determine Financial Year
        now = datetime.now()
        year = now.year
        if now.month >= 4:  # Financial year starts in April
            fy = f"{str(year)[-2:]}-{str(year+1)[-2:]}"
        else:
            fy = f"{str(year-1)[-2:]}-{str(year)[-2:]}"
        
        prefix = f"PMN/{fy}/"

        # 2. Find the last record with this prefix
        last_item = PmnFile.query.filter(
            PmnFile.external_no.like(f"{prefix}%")
        ).order_by(PmnFile.id.desc()).first()

        if last_item and last_item.external_no:
            try:
                # Extract the number after the last slash and increment
                last_num = int(last_item.external_no.split('/')[-1])
                new_num = max(last_num + 1, 142)
            except (ValueError, IndexError):
                new_num = 142
        else:
            new_num = 142

        return f"{prefix}{new_num}"
    
    @classmethod
    def generateCustom_next_external_no(cls):
        # 1. Determine Financial Year
        now = datetime.now()
        year = now.year
        if now.month >= 4:  # Financial year starts in April
            fy = f"{str(year)[-2:]}-{str(year+1)[-2:]}"
        else:
            fy = f"{str(year-1)[-2:]}-{str(year)[-2:]}"
        
        prefix = f"offline/{fy}/"

        # 2. Find the last record with this prefix
        last_item = PmnFile.query.filter(
            PmnFile.external_no.like(f"{prefix}%")
        ).order_by(PmnFile.id.desc()).first()

        if last_item and last_item.external_no:
            try:
                # Extract the number after the last slash and increment
                last_num = int(last_item.external_no.split('/')[-1])
                new_num = max(last_num + 1, 157)
            except (ValueError, IndexError):
                new_num = 157
        else:
            new_num = 157

        return f"{prefix}{new_num}"

class PmnFileItem(db.Model):
    __tablename__ = "pmn_file_items" # Recommended snake_case plural

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    file_id = db.Column(db.Integer, db.ForeignKey("pmn_files.id"), nullable=False)

    # Core Business Fields
    
    name = db.Column(db.String(300), nullable=True)        # Customer/Entity Name
    phone_no = db.Column(db.String(20), nullable=True)

    # Address Details
    address = db.Column(db.Text, nullable=True)
    city = db.Column(db.String(200), nullable=True)
    state = db.Column(db.String(100), nullable=True)
    

    # SKU / Product Logic
    sku = db.Column(db.String(100), nullable=True)         # Raw SKU string from Excel
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    
    # Financials
    cogs = db.Column(db.Float, nullable=True, default=0.0) # Cost of Goods Sold
    qty = db.Column(db.Integer, nullable=True, default=1)

    # Relationships
    
    product = db.relationship("Product")




    


    
