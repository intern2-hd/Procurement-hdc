from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 
from core.models.Project.Ticket import Ticket


class ProductionTask(db.Model):
    __tablename__ = "production_tasks"

    id = db.Column(db.Integer, primary_key=True)

    # 1. Use the TABLE NAME string in the ForeignKey
    mfg_link_id = db.Column(db.Integer, db.ForeignKey("mfg_plan_ticket_links.id"), nullable=True)

    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=True)
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    worker_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    assigned_qty = db.Column(db.Integer, nullable=False)
    completed_qty = db.Column(db.Integer, default=0)

    test_column = db.Column(db.String(100), nullable=True) # For testing purposes, can be removed later

    status = db.Column(db.String(50), default="assigned")
    # assigned / in_progress / completed

    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)

    # 🟢 Priority: urgent, medium, low
    priority = db.Column(db.String(20), default="medium", index=True,nullable=True) 
    
    # 🟢 Work Type: maintenance, customization, production, sampling
    work_type = db.Column(db.String(50), default="production", index=True,nullable=True)

    # Values: 'parallel' (Standard) or 'sequential' (Relay)
    flow_type = db.Column(db.String(20), default="parallel") 
    
    # For sequential tasks, we link them by a common ID
    group_id = db.Column(db.String(100), nullable=True)

    step_number = db.Column(db.Integer, default=0)

    is_last_stage = db.Column(db.Boolean, default=True)

    # Worker replacement tracking
    is_replaced = db.Column(db.Boolean, default=False)
    replaced_at = db.Column(db.DateTime, nullable=True)

    sku = db.relationship("Product")
    worker = db.relationship("User")
    ticket = db.relationship("Ticket")
    
    # somewhere in your app initialization (like in models/__init__.py)
    mfg_link = db.relationship("ManufacturingTicketLink", backref="tasks", lazy=True)
    

    