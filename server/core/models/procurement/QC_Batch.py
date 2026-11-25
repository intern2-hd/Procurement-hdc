import enum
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

    # Owner Approval
    is_received_by_owner = db.Column(db.Boolean, default=False)
    is_received_by_owner_at = db.Column(db.DateTime, nullable=True)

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
    vinculum_adj_key = db.Column(db.String(100), nullable=True)

    item_remarks = db.Column(db.Text, nullable=True)

    # Relationships
    batch = db.relationship("QCBatch", backref="items")

    def __repr__(self):
        return f"<QCBatchItem SKU: {self.sku_id} | Batch: {self.batch_id}>"

class QCWorkerStatus(enum.Enum):
    in_progress = "in_progress"
    paused = "paused"
    completed = "completed"

class QCWorkerSession(db.Model):
    __tablename__ = "qc_worker_sessions"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    gate_entry_id = db.Column(db.Integer, db.ForeignKey('gate_entries.id'), nullable=False)
    batch_item_id = db.Column(db.Integer, db.ForeignKey('qc_batch_items.id'), nullable=False)
    worker_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    
    # Status: using Python Enum (native_enum=False forces VARCHAR with CHECK constraint for safe Postgres migrations)
    status = db.Column(
        db.Enum(QCWorkerStatus, name="qc_worker_status_enum", native_enum=False), 
        default=QCWorkerStatus.in_progress, 
        nullable=False
    )

    # Time Tracking
    current_session_start = db.Column(db.DateTime, default=helpers.get_ist_now)
    duration_seconds = db.Column(db.Integer, default=0)

    # Worker-Specific Quantities
    session_passed_qty = db.Column(db.Integer, default=0)
    session_failed_qty = db.Column(db.Integer, default=0)
    
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, default=helpers.get_ist_now, onupdate=helpers.get_ist_now)

    # Relationships
    gate_entry = db.relationship("GateEntry", backref="qc_worker_sessions")
    batch_item = db.relationship("QCBatchItem", backref="worker_sessions")
    worker = db.relationship("User", foreign_keys=[worker_id])

    def __repr__(self):
        return f"<QCWorkerSession | Worker: {self.worker_id} | BatchItem: {self.batch_item_id} | Status: {self.status.value}>"


class QCReview(db.Model):
    __tablename__ = "qc_reviews"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    gate_entry_id = db.Column(db.Integer, db.ForeignKey(GateEntry.id), nullable=False)
    failure_rate = db.Column(db.Float, nullable=False, default=0.0)
    failed_qty = db.Column(db.Float, nullable=False, default=0.0)
    reason = db.Column(db.Text, nullable=False)
    remarks = db.Column(db.Text, nullable=True)
    
    # Status: pending_review, reviewed, rejected
    status = db.Column(db.String(50), default="pending_review", nullable=False)

    submitted_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    submitted_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)

    reviewed_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    reviewed_at = db.Column(db.DateTime, nullable=True)
    review_note = db.Column(db.Text, nullable=True)

    # Relationships
    gate_entry = db.relationship("GateEntry", backref=db.backref("qc_reviews", lazy=True))
    submitter = db.relationship("User", foreign_keys=[submitted_by], backref="qc_reviews_submitted")
    reviewer = db.relationship("User", foreign_keys=[reviewed_by], backref="qc_reviews_reviewed")

    def __repr__(self):
        return f"<QCReview {self.id} | GateEntry: {self.gate_entry_id} | Status: {self.status}>"


class QCReviewImage(db.Model):
    __tablename__ = "qc_review_images"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    qc_review_id = db.Column(db.Integer, db.ForeignKey('qc_reviews.id'), nullable=False)
    image_path = db.Column(db.Text, nullable=False)

    # Relationships
    qc_review = db.relationship("QCReview", backref=db.backref("images", cascade="all, delete-orphan"))

    def __repr__(self):
        return f"<QCReviewImage {self.id} | Review: {self.qc_review_id}>"