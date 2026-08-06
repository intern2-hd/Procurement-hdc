from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product

class MyntraSjitFile(db.Model):
    __tablename__ = "myntra_sjit_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Link to ticket
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=True, index=True)

    # Common external order tracking number
    external_order_number = db.Column(db.String(100), nullable=True, index=True)

    # File and storage details
    file_path = db.Column(db.String(500), nullable=True)
    original_filename = db.Column(db.String(300), nullable=True)

    # New Carton label, Packing List, Invoice, and Notes fields
    vinculum_invoice_number = db.Column(db.String(100), nullable=True)
    vinculum_file_path = db.Column(db.String(500), nullable=True)
    vinculum_file_filename = db.Column(db.String(300), nullable=True)
    cartoon_label_path = db.Column(db.String(500), nullable=True)
    cartoon_label_filename = db.Column(db.String(300), nullable=True)
    packing_list_path = db.Column(db.String(500), nullable=True)
    packing_list_filename = db.Column(db.String(300), nullable=True)
    packing_instruction_note = db.Column(db.Text, nullable=True)

    # Audit fields
    uploaded_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Relationships
    ticket = db.relationship("Ticket", backref="myntra_sjit_files")
    uploader = db.relationship("User", foreign_keys=[uploaded_by])
    
    items = db.relationship(
        "MyntraSjitFileItem",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )

    carton_labels = db.relationship(
        "MyntraSjitCartonLabel",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )

    def __repr__(self):
        return f"<MyntraSjitFile {self.id} | ExternalOrder: {self.external_order_number}>"


class MyntraSjitFileItem(db.Model):
    __tablename__ = "myntra_sjit_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # File link
    file_id = db.Column(db.Integer, db.ForeignKey("myntra_sjit_files.id"), nullable=False, index=True)

    # Matching logic linking to product catalog
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True, index=True)
    product = db.relationship("Product")

    # Fields parsed from PO
    style_id = db.Column(db.String(100), nullable=True, index=True)
    sku_code = db.Column(db.String(100), nullable=True, index=True)
    quantity = db.Column(db.Integer, nullable=True)
    vendor_article_no = db.Column(db.String(100), nullable=True)
    vendor_article_name = db.Column(db.String(300), nullable=True)
    size = db.Column(db.String(50), nullable=True)
    gender = db.Column(db.String(50), nullable=True)
    brand_name = db.Column(db.String(100), nullable=True)
    article_type_name = db.Column(db.String(150), nullable=True)
    hsn_code = db.Column(db.String(50), nullable=True)
    source_wh = db.Column(db.String(300), nullable=True)
    destination_wh = db.Column(db.String(300), nullable=True)
    mrp = db.Column(db.Float, nullable=True)
    unit_cost = db.Column(db.Float, nullable=True)
    list_price = db.Column(db.Float, nullable=True)
    landed_price = db.Column(db.Float, nullable=True)
    igst_rate = db.Column(db.Float, nullable=True)
    igst_amount = db.Column(db.Float, nullable=True)

    def __repr__(self):
        return f"<MyntraSjitFileItem {self.id} | Style: {self.style_id} | SKU: {self.sku_code}>"


class MyntraSjitCartonLabel(db.Model):
    __tablename__ = "myntra_sjit_carton_labels"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    file_id = db.Column(db.Integer, db.ForeignKey("myntra_sjit_files.id"), nullable=False, index=True)
    
    cartoon_label_path = db.Column(db.String(1000), nullable=False)
    cartoon_label_filename = db.Column(db.String(1000), nullable=False)
    
    uploaded_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)

    def __repr__(self):
        return f"<MyntraSjitCartonLabel {self.id} | File: {self.file_id}>"
