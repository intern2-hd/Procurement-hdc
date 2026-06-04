from core import db
from core.libs import helpers


class ProductionQc(db.Model):
    __tablename__ = "production_qc"

    id = db.Column(db.Integer, primary_key=True)

    # Parent Manufacturing Plan
    plan_id = db.Column(
        db.Integer,
        db.ForeignKey("manufacturing_plans.id"),
        nullable=False
    )

    qc_no = db.Column(
        db.String(100),
        unique=True,
        nullable=True
    )

    qc_type = db.Column(
        db.String(50),
        default="warehouse"
    )
    # warehouse
    # inline
    # final

    status = db.Column(
        db.String(50),
        default="open"
    )
    # open
    # rework_created
    # completed

    remarks = db.Column(
        db.String(1000),
        nullable=True
    )

    checked_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id")
    )

    checked_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now
    )

    created_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now
    )

    plan = db.relationship("ManufacturingPlan")







class ProductionQcLine(db.Model):
    __tablename__ = "production_qc_lines"

    id = db.Column(db.Integer, primary_key=True)

    qc_id = db.Column(
        db.Integer,
        db.ForeignKey("production_qc.id"),
        nullable=False
    )

    plan_item_id = db.Column(
        db.Integer,
        db.ForeignKey("manufacturing_plan_items.id"),
        nullable=True
    )

    dispatch_id = db.Column(
        db.Integer,
        db.ForeignKey("production_dispatch.id"),
        nullable=True
    )

    manifest_id = db.Column(
        db.Integer,
        db.ForeignKey("dispatch_manifest.id"),
        nullable=True
    )

    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id"),
        nullable=False
    )

    

    failed_qty = db.Column(
        db.Float,
        nullable=False
    )

    failure_type = db.Column(
        db.String(50),
        default="component"
    )
    # component
    # finished_good

    reason = db.Column(
        db.String(500),
        nullable=True
    )

    action_required = db.Column(
        db.String(50),
        default="rework"
    )
    # rework
    # scrap
    # accept

    rework_dispatch_id = db.Column(
        db.Integer,
        db.ForeignKey("production_dispatch.id"),
        nullable=True
    )

    status = db.Column(
        db.String(50),
        default="open"
    )
    # open
    # rework_created
    # completed
    # scrapped

    created_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now
    )

    component_id = db.Column(
    db.Integer,
    db.ForeignKey("products.id"),
    nullable=True
    )

    qc = db.relationship(
        "ProductionQc",
        backref=db.backref(
            "lines",
            cascade="all, delete-orphan"
        )
    )

    

    product = db.relationship(
        "Product",
        foreign_keys=[product_id]
    )

    component = db.relationship(
        "Product",
        foreign_keys=[component_id]
    )
