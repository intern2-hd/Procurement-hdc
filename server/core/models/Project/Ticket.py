from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product
from core.models.Project.States import State
from core.models.Project.HamleysStores import HamleysStore
import enum


class TicketLocation(enum.Enum):
    AHMEDABAD = "Ahmedabad"
    DELHI = "Delhi"


class Ticket(db.Model):
    __tablename__ = "tickets"

    # NOTE: It's common practice to use 'id' as the PK name,

    project_id = db.Column(
        db.Integer, primary_key=True, autoincrement=True, nullable=False
    )

    project_name = db.Column(db.String(500), nullable=True)

    # The ID of the parent ticket. NULL if this is a top-level ticket.
    parent_id = db.Column(
        db.Integer, db.ForeignKey("tickets.project_id"), nullable=True
    )

    # Relationship to the parent ticket (optional)
    parent = db.relationship(
        "Ticket",
        remote_side=[project_id],  # Ensures the foreign key references the PK
        backref=db.backref("sub_tickets", lazy="dynamic", cascade="all, delete-orphan"),
    )

    # Foreign keys (Existing fields)
    sku_id = db.Column(db.Integer, db.ForeignKey(Product.id), nullable=True)
    requester_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    owner_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Business fields (Existing fields)
    qty = db.Column(db.Integer, nullable=True)
    uom = db.Column(db.String(50), nullable=True)
    deadline_date = db.Column(db.Date(), nullable=True)
    remarks = db.Column(db.String(1000), nullable=True)

    ticket_type = db.Column(db.String(200), nullable=True, default="General")
    is_final = db.Column(
        db.Boolean,
        nullable=False,
        default=False,
        server_default=db.text("false"),
    )

    # Workflow/state fields (Existing fields)
    is_new = db.Column(db.Boolean, default=True, nullable=False)
    is_locked = db.Column(
        db.Boolean, nullable=False, default=False, server_default=db.text("false")
    )
    tally_voucher_number = db.Column(db.String(250), nullable=True, index=True)
    state = db.Column(
        db.String(50),
        default="raised",
        nullable=False,
    )
    status = db.Column(
        db.String(100),
        default="Raised",
        nullable=False,
    )
    approved_date = db.Column(db.Date(), nullable=True)
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    # Audit fields (Existing fields)
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    start_date = db.Column(db.DateTime(), nullable=True)
    completion_date = db.Column(db.DateTime(), nullable=True)

    status_remarks = db.Column(db.String(500), nullable=True)

    assigned_department = db.Column(db.String(200), nullable=True)

    location = db.Column(
        db.String(50),
        default=TicketLocation.AHMEDABAD.value,
        server_default=TicketLocation.AHMEDABAD.value,
        nullable=True,
    )

    channel = db.Column(db.String(200), nullable=True, index=True)

    shipped_to_state_id = db.Column(
        db.Integer, db.ForeignKey("states.id"), nullable=True
    )

    shipped_to_city = db.Column(db.String(200), nullable=True)

    shipped_to_state = db.relationship("State")

    follow_on_remarks = db.Column(db.String(500), nullable=True)

    hamleys_store_id = db.Column(
        db.Integer, db.ForeignKey("hamleys_stores.id"), nullable=True
    )
    hamleys_store = db.relationship("HamleysStore")

    # ✅ Add PMN Fields here
    customer_name = db.Column(db.String(500), nullable=True)
    customer_address = db.Column(db.String(1000), nullable=True)
    customer_pincode = db.Column(db.String(20), nullable=True)
    customer_phone = db.Column(db.String(20), nullable=True)

    currency = db.Column(db.String(50), nullable=True)

    # ✅ Revised Deadline (original deadline_date stays as-is, set once)
    revised_deadline = db.Column(db.Date(), nullable=True)

    # ✅ Activity Log — append-only text log of all ticket changes
    # Format: [timestamp] message (by user_email)
    activity_log = db.Column(db.Text, nullable=True)

    # dispatched staus
    is_dispatched = db.Column(db.Boolean, default=False)

    is_dispatched_at = db.Column(db.DateTime(timezone=True), nullable=True)

    is_dispatched_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id"),
        nullable=True,
    )

    # Assembling (WH-Packaging) workflow fields
    # Permanent, one-way flag: once the component consumption sheet has been
    # downloaded, the SKU/qty list on the ticket is frozen for good.
    is_component_sheet_downloaded = db.Column(
        db.Boolean, nullable=False, default=False, server_default=db.text("false")
    )
    component_sheet_downloaded_at = db.Column(db.DateTime(), nullable=True)

    # Only meaningful when the ticket's aggregated BOM contains raw_material/
    # semi_finished components; bypassed entirely otherwise.
    is_production_issue_confirmed = db.Column(
        db.Boolean, nullable=False, default=False, server_default=db.text("false")
    )
    production_issue_confirmed_at = db.Column(db.DateTime(), nullable=True)

    # Relationships (Existing fields)
    sku = db.relationship("Product")
    requester = db.relationship("User", foreign_keys=[requester_id])
    owner = db.relationship("User", foreign_keys=[owner_id])

    def __repr__(self):
        return f"<Ticket {self.project_id} | Parent: {self.parent_id}>"

    @classmethod
    def get_root_tickets(cls):
        """Fetches all top-level (non-sub) tickets."""
        return cls.query.filter(cls.parent_id == None).all()

    @classmethod
    def get_sub_tickets(cls, parent_id):
        """Fetches all direct sub-tickets for a given parent_id."""
        return cls.query.filter(cls.parent_id == parent_id).all()

    @classmethod
    def update_status(self, new_status):
        """Updates the ticket status and marks the update timestamp."""
        # Optional: Add validation to check if new_status is valid (e.g., in a list of allowed statuses)
        if new_status in ["In-Progress", "Completed", "New"]:
            self.status = new_status
            # Ensure updated_at is set to the current time, though onupdate should handle this
            self.updated_at = helpers.get_ist_now()
            db.session.commit()
            return True
        return False

    def add_follow_on_remarks(self, user_name, remark_text):
        timestamp = helpers.get_ist_now()
        new_entry = f"[{timestamp} | {user_name}]:{remark_text}"

        if self.follow_on_remarks:
            self.follow_on_remarks = f"{self.follow_on_remarks}\n{new_entry}"
        else:
            self.follow_on_remarks = new_entry

    def add_log(self, message, user_email=None):
        """Append a timestamped entry to the activity_log."""
        timestamp = helpers.get_ist_now()
        by_part = f" (by {user_email})" if user_email else ""
        new_entry = f"[{timestamp}] {message}{by_part}"

        if self.activity_log:
            self.activity_log = f"{self.activity_log}\n{new_entry}"
        else:
            self.activity_log = new_entry


class TicketAttachment(db.Model):
    __tablename__ = "ticket_attachments"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(
        db.Integer, db.ForeignKey("tickets.project_id"), nullable=False
    )

    # URL from OneDrive or your storage provider
    file_url = db.Column(db.String(500), nullable=False)
    file_name = db.Column(db.String(200), nullable=True)

    # Distinguish between 'image' and 'voice_message'
    file_type = db.Column(db.String(50), nullable=False)

    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Relationship back to Ticket
    ticket = db.relationship(
        "Ticket", backref=db.backref("attachments", cascade="all, delete-orphan")
    )
    uploader = db.relationship("User")
