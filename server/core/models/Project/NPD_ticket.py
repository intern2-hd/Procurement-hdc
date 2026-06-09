from core import db
from core.libs import helpers
from core.models.user.user import User

class NPDTicket(db.Model):
    __tablename__ = "npd_tickets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    project_name = db.Column(db.String(500), nullable=False)
    owner_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    
    # Status Enum: 'Pending Approval', 'Raised', 'In-Progress', 'Completed', 'Rejected'
    status = db.Column(
        db.String(50),
        default="Pending Approval",
        nullable=False,
    )
    
    deadline = db.Column(db.Date(), nullable=False)
    revised_deadline = db.Column(db.Date(), nullable=True)
    
    approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    approved_at = db.Column(db.DateTime(), nullable=True)
    
    moodboard_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    moodboard_approved_at = db.Column(db.DateTime(), nullable=True)
    
    remarks = db.Column(db.String(1000), nullable=True)
    
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    # Relationships
    owner = db.relationship("User", foreign_keys=[owner_id])
    creator = db.relationship("User", foreign_keys=[created_by])
    approver = db.relationship("User", foreign_keys=[approved_by])
    moodboard_approver = db.relationship("User", foreign_keys=[moodboard_approved_by])

    def __repr__(self):
        return f"<NPDTicket {self.id} | Project: {self.project_name}>"


class NPDTicketImage(db.Model):
    __tablename__ = "npd_ticket_images"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    npd_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="CASCADE"),
        nullable=False,
    )
    
    image_url = db.Column(db.String(500), nullable=True)
    video_url = db.Column(db.String(500), nullable=True)
    image_name = db.Column(db.String(200), nullable=True)
    onedrive_id = db.Column(db.String(200), nullable=True)
    
    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    # Relationships
    npd_ticket = db.relationship(
        "NPDTicket",
        backref=db.backref("images", cascade="all, delete-orphan", lazy="dynamic"),
    )
    uploader = db.relationship("User", foreign_keys=[uploaded_by])

    def __repr__(self):
        return f"<NPDTicketImage {self.id} | Ticket: {self.npd_ticket_id}>"
