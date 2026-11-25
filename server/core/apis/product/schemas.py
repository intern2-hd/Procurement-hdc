from core import ma
from core.models.product.classification import Classification
from core.models.product.fabric import Fabric
from core.models.product.hsn import hsnCode
from core.models.product.product import Product, ProductTag, ProcurementType
from core.models.product.size import Size
from core.models.product.tag import Tag
from core.models.user.user import User

from core.models.product.bombing import ProductBombing
from core.models.product.main_product_type import MainProductType


class VendorSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = User
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


class ProcurementTypeSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = ProcurementType
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


class ProductSchema(ma.SQLAlchemySchema):
    class Meta:
        model = Product
        load_instance = True
        classification = ma.auto_field()

    id = ma.auto_field()
    sku = ma.auto_field()
    fnsku = ma.auto_field()
    name = ma.auto_field()
    is_bundle = ma.auto_field()
    category = ma.auto_field()
    main_product_type_id = ma.auto_field()
    npd_project_id = ma.auto_field()
    npd_ticket_id = ma.auto_field()
    sub_category = ma.auto_field()
    rm_category_id = ma.auto_field()
    barcode = ma.auto_field()
    asin = ma.auto_field()
    blinkit_item_code = ma.auto_field()
    myntra_sjit_style_id = ma.auto_field()
    myntra_style_id = ma.auto_field()
    nykaa_style_id = ma.auto_field()
    nykaa_fashion_style_id = ma.auto_field()
    image_url = ma.Method("get_image_url")
    techpack_pdf_url = ma.auto_field()
    techpack_pdf_filename = ma.auto_field()
    techpack_pdf_onedrive_id = ma.auto_field()
    description = ma.auto_field()
    remark = ma.auto_field()

    fabrics = ma.auto_field()
    tags = ma.auto_field()
    preferred_vendors = ma.Nested(VendorSchema, many=True)
    procurement_types = ma.Nested(ProcurementTypeSchema, many=True)

    color = ma.auto_field()
    size = ma.auto_field()
    hsn = ma.auto_field()
    classification = ma.auto_field()
    calculated_mrp = ma.auto_field()
    mrp = ma.auto_field()
    cop = ma.auto_field()
    landing_price = ma.auto_field()
    purchase_unit_rate = ma.auto_field()
    purchase_gst_pct = ma.auto_field()
    shipping_unit_rate = ma.auto_field()
    shipping_gst_pct = ma.auto_field()
    labor_unit_rate = ma.auto_field()
    labor_gst_pct = ma.auto_field()
    cogs = ma.auto_field()
    asp = ma.auto_field()

    unit_of_measure = ma.auto_field()
    material = ma.auto_field()
    weight = ma.auto_field()
    height_dimension = ma.auto_field()
    width_dimension = ma.auto_field()
    length_dimension = ma.auto_field()

    vendor_lead_time = ma.auto_field()
    moq = ma.auto_field()
    min_batch_qty = ma.auto_field()
    competitor_price = ma.auto_field()
    min_launch_qty = ma.auto_field()
    status = ma.auto_field()
    type = ma.auto_field()

    value = ma.auto_field()
    utilization = ma.auto_field()
    min_stock = ma.auto_field()
    max_stock = ma.auto_field()
    available_stock = ma.auto_field()
    daily_run_rate = ma.auto_field()
    stock_updated_at = ma.auto_field()
    bin = ma.auto_field()
    rm_bin = ma.auto_field()
    rm_delhi_bin = ma.auto_field()
    min_batch_qty = ma.auto_field()

    rawmaterial_type = ma.auto_field()
    rawmaterial_size = ma.auto_field()
    shape_design = ma.auto_field()
    rm_bin = ma.auto_field()

    created_by = ma.auto_field()
    updated_by = ma.auto_field()
    created_at = ma.auto_field()

    is_product_approved = ma.auto_field()
    approved_by_id = ma.auto_field()
    approved_at = ma.auto_field()

    final_image_url = ma.Method("get_final_image_url")
    created_in_vinculum = ma.auto_field()
    created_in_tally = ma.auto_field()
    requires_barcode_sku = ma.auto_field()
    requires_dimensions = ma.auto_field()
    has_bom = ma.Method("get_has_bom")
    has_packaging_bom = ma.Method("get_has_packaging_bom")
    is_bom_approved = ma.auto_field()

    def get_has_bom(self, obj):
        from core.models.product.BOMMaterial import BOMMaterial

        has_new_bom = BOMMaterial.query.filter_by(parent_id=obj.id).first() is not None
        return has_new_bom

    def get_has_packaging_bom(self, obj):
        if not obj.is_bundle:
            return False

        from core.models.product.BOMMaterial import BOMMaterial
        from core.models.product.product import Product, TypeEnum

        packaging_bom = (
            BOMMaterial.query.join(Product, BOMMaterial.component_id == Product.id)
            .filter(BOMMaterial.parent_id == obj.id, Product.type == TypeEnum.packaging)
            .first()
        )

        return packaging_bom is not None

    def get_image_url(self, obj):
        if not obj.image_url:
            return obj.image_url
        if obj.image_url.startswith("http"):
            return obj.image_url
        from core.libs.azure_blob import get_sas_url

        return get_sas_url(obj.image_url, is_image=True)

    def get_final_image_url(self, obj):
        if not obj.final_image_url:
            return obj.final_image_url
        from core.libs.azure_blob import get_sas_url

        urls = []
        for url in obj.final_image_url.split(","):
            url = url.strip()
            if not url:
                continue
            if url.startswith("http"):
                urls.append(url)
            else:
                urls.append(get_sas_url(url, is_image=True))
        return ",".join(urls) if urls else None


# import these for creating db dumps
product_schema = ProductSchema()
products_schema = ProductSchema(many=True)


class SkuProductSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Product
        load_instance = True

    id = ma.auto_field()
    sku = ma.auto_field()
    unit_of_measure = ma.auto_field()
    available_stock = ma.auto_field()
    is_bundle = ma.auto_field()
    blinkit_item_code = ma.auto_field()
    myntra_sjit_style_id = ma.auto_field()
    category = ma.auto_field()
    name = ma.auto_field()
    mrp = ma.auto_field()
    bin = ma.auto_field()
    barcode = ma.auto_field()


# import these for creating dump dbs
sku_product_schema = SkuProductSchema()
sku_products_schema = SkuProductSchema(many=True)


class ProductSizeSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Size
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


product_size_schema = ProductSizeSchema()
product_sizes_schema = ProductSizeSchema(many=True)


class hsnCodeSchema(ma.SQLAlchemySchema):
    class Meta:
        model = hsnCode
        load_instance = True

    id = ma.auto_field()
    code = ma.auto_field()
    tax = ma.auto_field()


hsn_code_schema = hsnCodeSchema()
hsn_codes_schema = hsnCodeSchema(many=True)


class ProductFabricSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Fabric
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()
    code = ma.auto_field()
    description = ma.auto_field()


product_fabric_schema = ProductFabricSchema()
product_fabrics_schema = ProductFabricSchema(many=True)


class ProductClassificationSchema(ma.SQLAlchemySchema):
    class Meta:
        model = Classification
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


product_classification_schema = ProductClassificationSchema()
product_classifications_schema = ProductClassificationSchema(many=True)


class ProductTagsSchema(ma.SQLAlchemySchema):
    class Meta:
        model = ProductTag
        load_instance = True

    id = ma.auto_field()
    product_id = ma.auto_field()
    tag_id = ma.auto_field()


# import these for creating db dumps

product_tag_schema = ProductTagsSchema()
product_tags_schema = ProductTagsSchema(many=True)


class TagSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Tag
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


tag_schema = TagSchema()
tags_schema = TagSchema(many=True)


class ProductBombingSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = ProductBombing
        load_instance = True

    id = ma.auto_field()
    product_id = ma.auto_field()
    sku = ma.auto_field()
    unit_of_measure = ma.auto_field()
    quantity = ma.auto_field()
    created_at = ma.auto_field()

    # Schema for a single object


product_bombing_schema = ProductBombingSchema(many=False)

# Schema for a list of objects
product_bombings_schema = ProductBombingSchema(many=True)


class MainProductTypeSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MainProductType
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()
    prefix_code = ma.auto_field()
    description = ma.auto_field()
    requires_hyphen = ma.auto_field()
    requires_barcode = ma.auto_field()
    is_finished_good_need_approval = ma.auto_field()


main_product_type_schema = MainProductTypeSchema()
main_product_types_schema = MainProductTypeSchema(many=True)
