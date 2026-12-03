import enum
from core import db
from core.libs import helpers
from core.models.user.user import User


class NPDTaskTypeEnum(str, enum.Enum):
    PROCUREMENT = "Procurement"
    PRODUCTION = "Production"
    MARKETING = "Marketing"
    CREATIVE = "Creative"
    GENERAL = "General"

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
    collection = db.Column(db.String(255), nullable=True, default="Winter collection 2026-27")
    main_product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=True)
    applied_template_ids = db.Column(db.JSON, nullable=True, default=list)
    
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
    main_product = db.relationship("Product", foreign_keys=[main_product_id])
    tasks = db.relationship(
        "NPDTask",
        backref="ticket",
        cascade="all, delete-orphan",
        lazy="dynamic",
        foreign_keys="NPDTask.npd_ticket_id",
        order_by="NPDTask.stage_order.asc(), NPDTask.id.asc()",
    )
    products = db.relationship(
        "Product",
        backref="npd_ticket",
        lazy="dynamic",
        foreign_keys="Product.npd_ticket_id",
    )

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


class NPDTask(db.Model):
    __tablename__ = "npd_tasks"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    npd_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    task_details = db.Column(db.String(1000), nullable=False)
    owner_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False, index=True)
    designated_manager_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    
    deadline = db.Column(db.Date(), nullable=False)
    revised_deadline = db.Column(db.Date(), nullable=True)
    
    # Status: 'Pending', 'In Progress', 'Completed', 'Overdue', 'On Hold'
    status = db.Column(db.String(50), default="Pending", nullable=False, index=True)
    task_type = db.Column(
        db.String(50),
        default=NPDTaskTypeEnum.GENERAL.value,
        nullable=False,
        index=True,
    )
    stage_order = db.Column(db.Integer, default=1, nullable=True)
    is_standard = db.Column(db.Boolean, default=False, nullable=False)
    channel = db.Column(db.String(100), nullable=True, index=True)
    collection_part = db.Column(db.String(255), nullable=True)
    template_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_task_templates.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    linked_skus = db.Column(db.JSON, default=list, nullable=True)
    linked_source_task_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tasks.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    linked_source_ticket_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tickets.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    sync_linked_status = db.Column(db.Boolean, default=False, nullable=False)
    reference_images = db.Column(db.JSON, default=list, nullable=True)
    
    completed_at = db.Column(db.DateTime(), nullable=True)
    completed_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    escalated_at = db.Column(db.DateTime(), nullable=True)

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
    owner = db.relationship("User", foreign_keys=[owner_id])
    designated_manager = db.relationship("User", foreign_keys=[designated_manager_id])
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])
    completer = db.relationship("User", foreign_keys=[completed_by])
    template = db.relationship("NPDTaskTemplate", foreign_keys=[template_id])
    linked_source_ticket = db.relationship("NPDTicket", foreign_keys=[linked_source_ticket_id])
    remarks_list = db.relationship(
        "NPDTaskRemark",
        backref="task",
        cascade="all, delete-orphan",
        lazy="dynamic",
        order_by="NPDTaskRemark.id.desc()",
    )

    def to_dict(self):
        from datetime import date
        effective_deadline = self.revised_deadline or self.deadline
        is_overdue = False
        if self.status not in ["Completed"] and effective_deadline:
            is_overdue = effective_deadline < date.today()

        return {
            "id": self.id,
            "npd_ticket_id": self.npd_ticket_id,
            "task_details": self.task_details,
            "owner_id": self.owner_id,
            "owner_name": (self.owner.name or self.owner.email) if self.owner else None,
            "owner_email": self.owner.email if self.owner else None,
            "designated_manager_id": self.designated_manager_id,
            "designated_manager_name": (
                (self.designated_manager.name or self.designated_manager.email)
                if self.designated_manager
                else None
            ),
            "designated_manager_email": (
                self.designated_manager.email if self.designated_manager else None
            ),
            "deadline": self.deadline.strftime("%Y-%m-%d") if self.deadline else None,
            "revised_deadline": (
                self.revised_deadline.strftime("%Y-%m-%d")
                if self.revised_deadline
                else None
            ),
            "status": self.status,
            "task_type": self.task_type or NPDTaskTypeEnum.GENERAL.value,
            "is_overdue": is_overdue,
            "stage_order": self.stage_order,
            "is_standard": self.is_standard,
            "channel": self.channel,
            "collection_part": self.collection_part,
            "template_id": self.template_id,
            "template_name": self.template.name if self.template else None,
            "linked_skus": self.linked_skus or [],
            "linked_source_task_id": self.linked_source_task_id,
            "linked_source_ticket_id": self.linked_source_ticket_id,
            "linked_source_ticket_name": (
                self.linked_source_ticket.project_name if self.linked_source_ticket else None
            ),
            "sync_linked_status": bool(self.sync_linked_status),
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "completed_by": self.completed_by,
            "completed_by_name": (
                (self.completer.name or self.completer.email)
                if self.completer
                else None
            ),
            "escalated_at": self.escalated_at.isoformat() if self.escalated_at else None,
            "created_by": self.created_by,
            "created_by_name": (
                (self.creator.name or self.creator.email) if self.creator else None
            ),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_by": self.updated_by,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "reference_images": self.reference_images or [],
            "remarks": [r.to_dict() for r in self.remarks_list.all()],
        }

    def __repr__(self):
        return f"<NPDTask {self.id} | Ticket: {self.npd_ticket_id} | {self.task_details[:30]}>"


class NPDTaskRemark(db.Model):
    __tablename__ = "npd_task_remarks"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    task_id = db.Column(
        db.Integer,
        db.ForeignKey("npd_tasks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    remark = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)

    user = db.relationship("User", foreign_keys=[user_id])

    def to_dict(self):
        return {
            "id": self.id,
            "task_id": self.task_id,
            "user_id": self.user_id,
            "user_name": (self.user.name or self.user.email) if self.user else None,
            "user_email": self.user.email if self.user else None,
            "remark": self.remark,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }

    def __repr__(self):
        return f"<NPDTaskRemark {self.id} | Task: {self.task_id}>"

