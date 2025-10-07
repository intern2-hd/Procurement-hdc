from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product   # assuming SKU/Product model
   # assuming Project model

   


class Ticket(db.Model):
    __tablename__ = "tickets"

    project_id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)

    project_name = db.Column(db.String(500),nullable=True)

    # Foreign keys
    
    sku_id = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=True)

    requester_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    owner_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Business fields
    qty = db.Column(db.Integer, nullable=True)
    uom = db.Column(db.String(50), nullable=True)  # copy from SKU at creation
    deadline_date = db.Column(db.Date(), nullable=True)
    remarks = db.Column(db.String(500), nullable=True)

    # Workflow/state fields
    is_new = db.Column(db.Boolean, default=True, nullable=False)
    state = db.Column(
        db.String(50),
        default="raised",
        nullable=False,
    )  # raised, approved, in_production, in_packaging, completed, cancelled

    status = db.Column(
        db.String(100),
        default="Ticket Raised",
        nullable=False,
    )  # user-friendly display, e.g., "Waiting for approval", "Completed"

    approved_date = db.Column(db.Date(), nullable=True)
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    # Audit fields
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    # Relationships
    
    sku = db.relationship("Product")
    requester = db.relationship("User", foreign_keys=[requester_id])
    owner = db.relationship("User", foreign_keys=[owner_id])