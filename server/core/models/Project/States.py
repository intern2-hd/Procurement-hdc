from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 

class State(db.Model):
    __tablename__ = "states"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    state_name = db.Column(db.String(100), nullable=False, unique=True)
    blinkit_customer_code = db.Column(db.String(100), nullable=True)
    amazon_customer_code = db.Column(db.String(100), nullable=True)
    hamleys_customer_code = db.Column(db.String(100),nullable=True)
    swiggy_customer_code = db.Column(db.String(100), nullable=True)
    myntra_customer_code = db.Column(db.String(100), nullable=True)
    amazon_fba_city = db.Column(db.String(100), nullable=True)
    broadway_customer_code = db.Column(db.String(100), nullable=True)
    aza_customer_code = db.Column(db.String(100), nullable=True)
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    def __repr__(self):
        return f"<State {self.state_name}>"
