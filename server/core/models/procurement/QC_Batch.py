from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.procurement.gate_entry_point import GateEntry

class QCBatch(db.Model):
    __tablename__ = "qc_batches"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    gate_entry_id = db.Column(db.Integer, db.ForeignKey(GateEntry.id), nullable=False)
    
    # Sequence like "Batch 1", "Batch 2"
    batch_no = db.Column(db.String(50), nullable=False)
    
    # Status: pending, in_progress, completed, failed
    status = db.Column(db.String(50), default="pending", nullable=False)

    qc_remarks = db.Column(db.Text, nullable=True)

    # Performance Timestamps (Personal Assessment)
    start_time = db.Column(db.DateTime, default=helpers.get_ist_now)
    end_time = db.Column(db.DateTime, nullable=True)
    
    # Total duration in seconds for SLA analytics
    duration_seconds = db.Column(db.Integer, default=0)

    # Audit Fields
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, default=helpers.get_ist_now, onupdate=helpers.get_ist_now)

    # Relationships
    gate_entry = db.relationship("GateEntry", backref="qc_batches")
    creator = db.relationship("User", foreign_keys=[created_by])
    
    def __repr__(self):
        return f"<QCBatch {self.batch_no} | GateEntry: {self.gate_entry_id}>"


class QCBatchItem(db.Model):
    __tablename__ = "qc_batch_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    batch_id = db.Column(db.Integer, db.ForeignKey('qc_batches.id'), nullable=False)
    
    # From SkuBifurcation model
    sku_id = db.Column(db.Integer, nullable=False) 
    
    # Quantity Logic
    received_qty = db.Column(db.Integer, nullable=False, default=0)
    passed_qty = db.Column(db.Integer, nullable=False, default=0)
    failed_qty = db.Column(db.Integer, nullable=False, default=0)

    # External Integration Flag (Vinculum)
    is_vinculum_updated = db.Column(db.Boolean, default=False)
    vinculum_updated_at = db.Column(db.DateTime, nullable=True)
    vinculum_qty_added = db.Column(db.Integer,nullable=True,default=0)

    item_remarks = db.Column(db.Text, nullable=True)

    # Relationships
    batch = db.relationship("QCBatch", backref="items")

    def __repr__(self):
        return f"<QCBatchItem SKU: {self.sku_id} | Batch: {self.batch_id}>"