from core import db
from core.libs import helpers
from sqlalchemy.dialects.postgresql import JSONB


class BOMHistory(db.Model):
    """
    Audit history table for BOM (Bill of Materials) changes.
    Tracks every creation, update, and deletion across Product Master,
    Manufacturing Plans, and Job Work Plans.
    """
    __tablename__ = "bom_history"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Parent Product linkage
    parent_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    parent_sku = db.Column(db.String(100), nullable=True, index=True)

    # Component Product linkage (SET NULL on delete so history record remains even if component is deleted)
    component_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    component_sku = db.Column(db.String(100), nullable=False, index=True)
    component_name = db.Column(db.String(255), nullable=True)

    # Action type: CREATED, UPDATED, DELETED, APPROVED, MIGRATED
    action = db.Column(db.String(50), nullable=False, index=True)

    # Source where the change occurred:
    # "Product Master Edit", "Product Master Create", "Manufacturing Plan BOM Bifurcation",
    # "Job Work Plan Component Deletion", "BOM Approval Migration"
    action_source = db.Column(db.String(100), nullable=False)

    # Business context identifier: e.g. "TicketLink #123", "Plan #45"
    context_id = db.Column(db.String(100), nullable=True)

    # User who performed the action
    performed_by = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    performed_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now_aware,
        nullable=False,
        index=True,
    )

    # Snapshots (stores qty_per_unit, uom, level, etc.)
    old_data = db.Column(JSONB, nullable=True)
    new_data = db.Column(JSONB, nullable=True)

    # Human-readable notes or remarks
    remarks = db.Column(db.Text, nullable=True)

    # Relationships
    parent = db.relationship(
        "Product",
        foreign_keys=[parent_id],
        backref=db.backref("bom_history_entries", lazy="dynamic", cascade="all, delete-orphan"),
    )
    component = db.relationship("Product", foreign_keys=[component_id])
    user = db.relationship("User", foreign_keys=[performed_by])
