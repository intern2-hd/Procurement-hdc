import copy
import json
from core import db
from core.libs import helpers
from core.models.user.user import User


def calc_content_signature(calc):
    """Canonical signature of calculator structure and inputs for change detection."""
    if not isinstance(calc, dict):
        return ""
    rows_sig = []
    for r in (calc.get("rows") or []):
        if not isinstance(r, dict):
            continue
        rows_sig.append({
            "id": str(r.get("id") or ""),
            "name": str(r.get("name") or "").strip(),
            "type": str(r.get("type") or ""),
            "value": "" if r.get("value") is None else str(r.get("value")).strip(),
            "formula": str(r.get("formula") or "").strip(),
            "fmt": str(r.get("fmt") or ""),
        })
    return json.dumps(
        {
            "name": str(calc.get("name") or "").strip(),
            "channel": str(calc.get("channel") or "").strip(),
            "rows": rows_sig,
        },
        sort_keys=True,
    )


def normalize_calculator_item(calc, doc=None):
    """Ensure every channel calculator carries explicit approval status & metadata."""
    if not isinstance(calc, dict):
        return calc
    item = copy.deepcopy(calc)

    if not item.get("status"):
        inherited_status = (getattr(doc, "status", None) or "Draft") if doc else "Draft"
        item["status"] = inherited_status
        if doc and inherited_status in ("Pending Approval", "Approved", "Rejected"):
            item.setdefault("submitted_by", doc.submitted_by)
            item.setdefault(
                "submitted_by_name",
                (doc.submitter.name or doc.submitter.email) if getattr(doc, "submitter", None) else None,
            )
            item.setdefault(
                "submitted_at",
                doc.submitted_at.isoformat() if getattr(doc, "submitted_at", None) else None,
            )
            item.setdefault("submission_notes", doc.submission_notes)
        if doc and inherited_status in ("Approved", "Rejected"):
            item.setdefault("approved_by", doc.approved_by)
            item.setdefault(
                "approved_by_name",
                (doc.approver.name or doc.approver.email) if getattr(doc, "approver", None) else None,
            )
            item.setdefault(
                "approved_at",
                doc.approved_at.isoformat() if getattr(doc, "approved_at", None) else None,
            )
            item.setdefault("approval_remarks", doc.approval_remarks)

    item.setdefault("reapproval_required", False)
    return item


def normalize_calculators_list(calculators, doc=None):
    if not isinstance(calculators, list):
        return []
    return [normalize_calculator_item(c, doc) for c in calculators]


def compute_aggregate_margin_status(calculators):
    """Derive document-level summary status from individual channel statuses."""
    if not calculators:
        return "Draft"
    statuses = [(c.get("status") or "Draft") for c in calculators if isinstance(c, dict)]
    if not statuses:
        return "Draft"
    if all(s == "Approved" for s in statuses):
        return "Approved"
    if any(s == "Pending Approval" for s in statuses):
        return "Pending Approval"
    if any(s == "Rejected" for s in statuses):
        return "Rejected"
    return "Draft"


def merge_calculators_with_reapproval(existing_calcs, incoming_calcs, doc=None):
    """
    Merge incoming calculator edits against persisted calculators.
    - Preserves per-channel approval metadata from server for unchanged channels.
    - If an Approved (or Pending Approval) channel's content changes, resets ONLY that
      channel back to Draft and marks reapproval_required=True when it was Approved.
    """
    normalized_existing = normalize_calculators_list(existing_calcs or [], doc)
    existing_by_id = {
        c.get("id"): c for c in normalized_existing if isinstance(c, dict) and c.get("id")
    }

    merged = []
    for inc in (incoming_calcs or []):
        if not isinstance(inc, dict):
            continue
        item = copy.deepcopy(inc)
        calc_id = item.get("id")
        prev = existing_by_id.get(calc_id)

        if prev:
            prev_status = prev.get("status") or "Draft"
            changed = calc_content_signature(prev) != calc_content_signature(item)

            if prev_status == "Approved" and changed:
                item["status"] = "Draft"
                item["reapproval_required"] = True
                item["last_approved_by_name"] = prev.get("approved_by_name")
                item["last_approved_at"] = prev.get("approved_at")
                item["approved_by"] = None
                item["approved_by_name"] = None
                item["approved_at"] = None
                item["approval_remarks"] = None
                item["submitted_by"] = None
                item["submitted_by_name"] = None
                item["submitted_at"] = None
                item["submission_notes"] = None
            elif prev_status == "Pending Approval" and changed:
                item["status"] = "Draft"
                item["reapproval_required"] = bool(prev.get("reapproval_required"))
                item["last_approved_by_name"] = prev.get("last_approved_by_name")
                item["last_approved_at"] = prev.get("last_approved_at")
                item["submitted_by"] = None
                item["submitted_by_name"] = None
                item["submitted_at"] = None
                item["submission_notes"] = None
                item["approved_by"] = None
                item["approved_by_name"] = None
                item["approved_at"] = None
                item["approval_remarks"] = None
            else:
                for key in (
                    "status",
                    "submitted_by",
                    "submitted_by_name",
                    "submitted_at",
                    "submission_notes",
                    "approved_by",
                    "approved_by_name",
                    "approved_at",
                    "approval_remarks",
                    "reapproval_required",
                    "last_approved_by_name",
                    "last_approved_at",
                ):
                    if key in prev:
                        item[key] = prev[key]
                item.setdefault("status", "Draft")
                item.setdefault("reapproval_required", False)
        else:
            item["status"] = "Draft"
            item["reapproval_required"] = False
            for key in (
                "submitted_by",
                "submitted_by_name",
                "submitted_at",
                "submission_notes",
                "approved_by",
                "approved_by_name",
                "approved_at",
                "approval_remarks",
                "last_approved_by_name",
                "last_approved_at",
            ):
                item[key] = None

        merged.append(item)

    return merged


class NPDMarginCalculator(db.Model):
    __tablename__ = "npd_ticket_margin_calculators"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    npd_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )

    # Status: Draft | Pending Approval | Approved | Rejected
    status = db.Column(db.String(50), default="Draft", nullable=False)

    # JSON array of calculators (each with id, name, rows: [ { id, name, type, value, formula, fmt } ])
    calculators = db.Column(db.JSON, nullable=True, default=list)

    # Submission Tracking
    submitted_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    submitted_at = db.Column(db.DateTime(), nullable=True)
    submission_notes = db.Column(db.String(500), nullable=True)

    # Approval Tracking
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approved_at = db.Column(db.DateTime(), nullable=True)
    approval_remarks = db.Column(db.String(500), nullable=True)

    # Metadata
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    # Relationships
    npd_ticket = db.relationship(
        "NPDTicket",
        backref=db.backref("margin_calculator", uselist=False, cascade="all, delete-orphan"),
    )
    submitter = db.relationship("User", foreign_keys=[submitted_by])
    approver = db.relationship("User", foreign_keys=[approved_by])
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])

    def to_dict(self):
        normalized_calcs = normalize_calculators_list(self.calculators or [], self)
        agg_status = (
            compute_aggregate_margin_status(normalized_calcs)
            if normalized_calcs
            else (self.status or "Draft")
        )
        summary = {
            "total": len(normalized_calcs),
            "approved": sum(1 for c in normalized_calcs if c.get("status") == "Approved"),
            "pending": sum(1 for c in normalized_calcs if c.get("status") == "Pending Approval"),
            "rejected": sum(1 for c in normalized_calcs if c.get("status") == "Rejected"),
            "draft": sum(1 for c in normalized_calcs if (c.get("status") or "Draft") == "Draft"),
            "reapproval_required": sum(1 for c in normalized_calcs if c.get("reapproval_required")),
        }
        return {
            "id": self.id,
            "npd_ticket_id": self.npd_ticket_id,
            "status": agg_status,
            "channel_summary": summary,
            "calculators": normalized_calcs,
            "submitted_by": self.submitted_by,
            "submitted_by_name": (self.submitter.name or self.submitter.email) if self.submitter else None,
            "submitted_at": self.submitted_at.isoformat() if self.submitted_at else None,
            "submission_notes": self.submission_notes,
            "approved_by": self.approved_by,
            "approved_by_name": (self.approver.name or self.approver.email) if self.approver else None,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "approval_remarks": self.approval_remarks,
            "created_by": self.created_by,
            "created_by_name": (self.creator.name or self.creator.email) if self.creator else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_by": self.updated_by,
            "updated_by_name": (self.updater.name or self.updater.email) if self.updater else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<NPDMarginCalculator {self.id} | Ticket: {self.npd_ticket_id} | Status: {self.status}>"
