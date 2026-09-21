import enum
from core import db
from core.libs import helpers
from core.models.user.user import User


class NPDProjectStatusEnum(str, enum.Enum):
    PENDING = "Pending"
    IN_PROGRESS = "In Progress"
    COMPLETED = "Completed"
    ON_HOLD = "On Hold"
    CANCELLED = "Cancelled"


class NPDProject(db.Model):
    __tablename__ = "npd_projects"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    project_name = db.Column(db.String(500), nullable=False)
    owner_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    start_date = db.Column(db.Date(), nullable=True)
    deadline = db.Column(db.Date(), nullable=True)
    revised_deadline = db.Column(db.Date(), nullable=True)
    remarks = db.Column(db.String(1000), nullable=True)

    status = db.Column(
        db.String(50),
        default=NPDProjectStatusEnum.PENDING.value,
        nullable=False,
    )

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
    products = db.relationship(
        "Product",
        backref="npd_project",
        lazy="dynamic",
        foreign_keys="Product.npd_project_id",
    )

    def to_dict(self):
        try:
            sku_count = self.products.filter_by(main_product_type_id=7).count()
        except Exception:
            sku_count = 0

        return {
            "id": self.id,
            "project_name": self.project_name,
            "owner_id": self.owner_id,
            "owner_name": self.owner.name if self.owner else None,
            "owner_email": self.owner.email if self.owner else None,
            "start_date": (
                self.start_date.strftime("%Y-%m-%d") if self.start_date else None
            ),
            "deadline": self.deadline.strftime("%Y-%m-%d") if self.deadline else None,
            "revised_deadline": (
                self.revised_deadline.strftime("%Y-%m-%d")
                if self.revised_deadline
                else None
            ),
            "remarks": self.remarks,
            "status": self.status,
            "sku_count": sku_count,
            "created_by": self.created_by,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<NPDProject {self.id} | Project: {self.project_name}>"

