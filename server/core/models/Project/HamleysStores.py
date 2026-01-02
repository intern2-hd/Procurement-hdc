from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product
from core.models.Project.States import State


class HamleysStore(db.Model):
    __tablename__ = "hamleys_stores"
    id = db.Column(db.Integer, primary_key=True)
    store_name = db.Column(db.String(255), nullable=True)
    store_code = db.Column(db.String(100), nullable=True)
    gst_no = db.Column(db.String(15), nullable=True) # Optional: keep store GST here too

    def __repr__(self):
        return f"<Store {self.store_name} ({self.store_code})>"