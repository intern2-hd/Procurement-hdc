from core import ma
from core.models.product.category.category import productCategory, RawMaterialCategory
from core.models.product.category.sub_category import productSubCategory


class ProductCategorySchema(ma.SQLAlchemySchema):
    class Meta:
        model = productCategory
        load_instance = True

    id = ma.auto_field()
    code = ma.auto_field()
    type = ma.auto_field()
    three_letter_code = ma.auto_field()
    description = ma.auto_field()

    # for backend only
    created_at = ma.auto_field()
    created_by = ma.auto_field()
    updated_by = ma.auto_field()


# import these for creating db dumps
product_category_schema = ProductCategorySchema()
product_categories_schema = ProductCategorySchema(many=True)


class ProductSubCategorySchema(ma.SQLAlchemySchema):
    class Meta:
        model = productSubCategory
        load_instance = True

    id = ma.auto_field()
    category_id = ma.auto_field()
    code = ma.auto_field()
    description = ma.auto_field()

    # for backend only
    created_at = ma.auto_field()
    created_by = ma.auto_field()
    updated_by = ma.auto_field()


# import these for creating db dumps
product_sub_category_schema = ProductSubCategorySchema()
product_sub_categories_schema = ProductSubCategorySchema(many=True)


class RawMaterialCategorySchema(ma.SQLAlchemySchema):
    class Meta:
        model = RawMaterialCategory
        load_instance = True

    id = ma.auto_field()
    code = ma.auto_field()
    description = ma.auto_field()
    created_at = ma.auto_field()
    created_by = ma.auto_field()
    updated_by = ma.auto_field()


# Dumps for RM categories
raw_material_category_schema = RawMaterialCategorySchema()
raw_material_categories_schema = RawMaterialCategorySchema(many=True)
