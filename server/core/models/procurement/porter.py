from core import db
from core.libs import helpers


class Porter(db.Model):
    """
    Model representing a Porter expense entry.
    """

    __tablename__ = "porter"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    title = db.Column(db.String(255), nullable=False)
    exp_date = db.Column(db.Date, nullable=False, index=True)
    amount = db.Column(db.Numeric(15, 2), nullable=False)
    comment = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(50), default="New", nullable=False, index=True)
    parent_id = db.Column(
        db.Integer,
        db.ForeignKey("porter.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    added_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    approved_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    approved_at = db.Column(db.DateTime(timezone=True), nullable=True)
    closed_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    closed_at = db.Column(db.DateTime(timezone=True), nullable=True)

    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )

    receipts = db.relationship(
        "PorterReceipt",
        backref="porter",
        cascade="all, delete-orphan",
        lazy=True,
    )

    children = db.relationship(
        "Porter",
        backref=db.backref("parent", remote_side=[id]),
        lazy=True,
    )

    creator = db.relationship("User", foreign_keys=[added_by], lazy="joined")
    approver = db.relationship("User", foreign_keys=[approved_by], lazy="joined")
    closer = db.relationship("User", foreign_keys=[closed_by], lazy="joined")

    def __repr__(self):
        return f"<Porter id={self.id} title={self.title} amount={self.amount} status={self.status} parent_id={self.parent_id}>"

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "exp_date": self.exp_date.isoformat() if self.exp_date else None,
            "amount": float(self.amount) if self.amount is not None else 0.0,
            "comment": self.comment,
            "status": self.status or "New",
            "parent_id": self.parent_id,
            "added_by": self.added_by,
            "added_by_name": (
                self.creator.name if self.creator and self.creator.name
                else (self.creator.email if self.creator else None)
            ),
            "approved_by": self.approved_by,
            "approved_by_name": (
                self.approver.name if self.approver and self.approver.name
                else (self.approver.email if self.approver else None)
            ),
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "closed_by": self.closed_by,
            "closed_by_name": (
                self.closer.name if self.closer and self.closer.name
                else (self.closer.email if self.closer else None)
            ),
            "closed_at": self.closed_at.isoformat() if self.closed_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "receipts": [r.to_dict() for r in self.receipts],
        }


class PorterReceipt(db.Model):
    """
    Model representing receipts/attachments for a Porter expense entry.
    """

    __tablename__ = "porter_recipts"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    porter_id = db.Column(
        db.Integer,
        db.ForeignKey("porter.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    url = db.Column(db.String(1000), nullable=False)

    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)

    @property
    def URL(self):
        return self.url

    @URL.setter
    def URL(self, value):
        self.url = value

    def __repr__(self):
        return f"<PorterReceipt id={self.id} porter_id={self.porter_id} url={self.url}>"

    def to_dict(self):
        return {
            "id": self.id,
            "porter_id": self.porter_id,
            "url": self.url,
            "URL": self.url,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
