from core import db
from .product import Product
from core.libs import helpers

class ProductBombing(db.Model):
    __tablename__ = "product_bombing"

    id = db.Column(db.Integer, primary_key= True, autoincrement=True, nullable= False)
    product_id = db.Column(db.Integer, db.ForeignKey(Product.id), nullable =False)
    sku = db.Column(db.String(50), nullable=False)
    unit_of_measure = db.Column(db.String(100), nullable=True)
    quantity = db.Column(db.Integer, nullable=False)


    image_url = db.Column(db.Text, nullable=True)


    created_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=True,
    )
    
    @classmethod


    def create(cls, product_id, sku, unit_of_measure, quantity, image_url):

        """Create a new Product Bombing record."""
        product_bombing = cls(
            product_id=product_id,
            sku=sku,
            unit_of_measure=unit_of_measure,
            quantity=quantity,


            image_url=image_url  


        )
        db.session.add(product_bombing)
        db.session.commit()
        return product_bombing

    @classmethod
    def get_by_id(cls, record_id):
        """Retrieves a single record by its ID."""
        return cls.query.filter(cls.id == record_id).first()

    @classmethod
    def get_by_product(cls, product_id):
        """Retrieves the bombing records by product id."""
        return cls.query.filter(cls.product_id == product_id).all()

    @classmethod
    def get_all(cls):
        """Retrieves all the bombing records."""
        return cls.query.all()

    def update(self, **kwargs):
        for key, value in kwargs.items():
            setattr(self, key, value)
        db.session.commit()
        return self

    def delete(self):
        db.session.delete(self)
        db.session.commit()