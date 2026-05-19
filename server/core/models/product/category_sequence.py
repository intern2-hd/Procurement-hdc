from core import db
from core.libs import helpers


class CategorySequence(db.Model):
    __tablename__ = "category_sequences"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    category_id = db.Column(
        db.Integer,
        db.ForeignKey("product_category.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    main_type_id = db.Column(
        db.Integer,
        db.ForeignKey("main_product_types.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    last_sequence = db.Column(db.Integer, nullable=False, default=0)

    __table_args__ = (
        db.UniqueConstraint(
            "category_id", "main_type_id", name="unique_category_main_type_sequence"
        ),
    )

    @classmethod
    def get_sequence(cls, category_id, main_type_id):
        record = (
            cls.query.filter_by(category_id=category_id, main_type_id=main_type_id)
            .with_for_update()
            .first()
        )
        if not record:
            record = cls(
                category_id=category_id, main_type_id=main_type_id, last_sequence=0
            )
            db.session.add(record)
            db.session.flush()  # To get it created in DB before returning
        return record

    @classmethod
    def get_next_sequence_number(cls, category_id, main_type_id):
        record = cls.get_sequence(category_id, main_type_id)
        return record.last_sequence + 1
