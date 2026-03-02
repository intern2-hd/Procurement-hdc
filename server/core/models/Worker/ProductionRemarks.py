from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 
from core.models.Project.Ticket import Ticket

class ProductionRemark(db.Model):
    __tablename__ = "production_remarks"

    id = db.Column(db.Integer, primary_key=True)
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False, index=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=True, index=True)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    
    remark = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now, index=True)

    # Relationships
    author = db.relationship("User")

# Indexing for the filter: "Show me all remarks for this SKU and this Ticket"
db.Index('idx_sku_ticket', ProductionRemark.sku_id, ProductionRemark.ticket_id)