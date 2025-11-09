# from core import db
# from core.libs import helpers
# from sqlalchemy import func


# # This is our new model for the Vinculum SKU data
# class OrderSku(db.Model):
#     __tablename__ = "pendency"

#     # --- Composite Primary Key ---
#     extern_order_no = db.Column(db.String(100), nullable=False)
#     sku = db.Column(db.String(100), nullable=False)

#     # --- Data from Vinculum Sheet ---
#     quantity = db.Column(db.Integer, nullable=True)
#     order_date = db.Column(db.DateTime, nullable=True, index=True)

#     # 🔹 (As you requested) This column stores the status from the *sheet*
#     order_status = db.Column(db.String(100), nullable=True)
#     sku_status = db.Column(db.String(100), nullable=False)

#     customer_name = db.Column(db.String(255), nullable=True)
#     phone_number = db.Column(db.String(50), nullable=True)
#     ship_by_date = db.Column(db.DateTime, nullable=True, index=True)

#     # --- Our Internal "Smart" Status (This is our version of "is_open") ---
#     # This is the column we control. It prevents "Shipped" orders
#     # from being overwritten by the next upload.
#     master_status = db.Column(
#         db.String(50), nullable=False, default="Pending", index=True
#     )

#     created_at = db.Column(db.DateTime, nullable=False, server_default=func.now())
#     updated_at = db.Column(
#         db.DateTime,
#         nullable=False,
#         server_default=func.now(),
#         onupdate=func.now(),
#     )

#     # We also add the composite key constraint, just like in your PO model
#     __table_args__ = (db.PrimaryKeyConstraint("extern_order_no", "sku", "sku_status"),)

#     def __repr__(self):
#         return f"<OrderSku(order={self.extern_order_no}, sku={self.sku},sku_status={self.sku_status}, status={self.master_status})>"

#     @classmethod
#     def get_all(cls):
#         """Retrieves all OrderSku records"""
#         return cls.query.order_by(cls.order_date.desc()).all()

#     @classmethod
#     def get_by_key(cls, order_no, sku, sku_status):
#         """Retrieves an OrderSku by its composite key."""
#         return cls.query.filter(
#             cls.extern_order_no == order_no,
#             cls.sku == sku,
#             cls.sku_status == sku_status,
#         ).first()
from core import db
from core.libs import helpers
from sqlalchemy import func


# This is our new model for the Vinculum SKU data
class OrderSku(db.Model):
    __tablename__ = "pendency"

    # --- New Composite Primary Key (Order + SKU) ---
    extern_order_no = db.Column(db.String(100), nullable=False, primary_key=True)
    sku = db.Column(db.String(100), nullable=False, primary_key=True)

    # --- Data from Vinculum Sheet ---
    # We will SUM these quantities during the upload
    total_qty = db.Column(db.Integer, nullable=True)  # Was 'quantity'
    open_qty = db.Column(db.Integer, nullable=True)  # New field

    order_date = db.Column(db.DateTime, nullable=True, index=True)
    ship_by_date = db.Column(db.DateTime, nullable=True, index=True)

    # These store the *last seen* status from the sheet for reference
    order_status = db.Column(db.String(255), nullable=True)
    line_status = db.Column(db.String(255), nullable=True)

    customer_name = db.Column(db.String(255), nullable=True)
    phone_number = db.Column(db.String(50), nullable=True)

    # --- Our Internal "Smart" Status ---
    # This is the column we control.
    # 'Pending': Actively in the filtered pendency report.
    # 'Closed': Manually closed by user (for old items) or
    #           automatically closed by the script (if it disappears from the report).
    app_status = db.Column(db.String(50), nullable=False, default="Pending", index=True)

    # This helps us decide if an item is '>90 days' old
    # first_seen_date = db.Column(
    #     db.DateTime, nullable=False, server_default=func.now(), index=True
    # )
    allocated_qty = db.Column(
        db.Integer, nullable=False, default=0
    )  # How much we allocated from available stock
    pending_qty = db.Column(
        db.Integer, nullable=False, default=0
    )  # Remaining qty to fulfill (open - allocated)
    priority_flag = db.Column(db.Boolean, nullable=False, default=False, index=True)

    created_at = db.Column(db.DateTime, nullable=False, server_default=func.now())
    # updated_at = db.Column(
    #     db.DateTime,
    #     nullable=False,
    #     server_default=func.now(),
    #     onupdate=func.now(),
    # )

    # We also add the composite key constraint
    __table_args__ = (db.PrimaryKeyConstraint("extern_order_no", "sku"),)

    def __repr__(self):
        return (
            f"<OrderSku(order={self.extern_order_no}, sku={self.sku}, open_qty={self.open_qty}, "
            f"allocated_qty={self.allocated_qty}, pending_qty={self.pending_qty}, "
            f"priority={self.priority_flag}, status={self.app_status})>"
        )

    @classmethod
    def get_all(cls):
        """Retrieves all OrderSku records"""
        return cls.query.order_by(cls.order_date.desc()).all()

    @classmethod
    def get_by_key(cls, order_no, sku):
        """Retrieves an OrderSku by its composite key."""
        return cls.query.filter(
            cls.extern_order_no == order_no,
            cls.sku == sku,
        ).first()
