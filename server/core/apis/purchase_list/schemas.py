from core import ma
from marshmallow import fields
from core.models.purchase_list.purchase_list import (
    PurchaseList,
    PurchaseListItem,
    ProvisionalVendor,
    PurchaseListAccessToken,
    PurchaseListTransaction,
    PurchaseListTransactionItem,
)
from core.models.product.product import Product


class ProvisionalVendorSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = ProvisionalVendor
        load_instance = True


class PurchaseListItemSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PurchaseListItem
        load_instance = True

    product_name = fields.String(attribute="product.name", dump_only=True)
    sku = fields.String(attribute="product.sku", dump_only=True)
    image_url = fields.Method("get_image_url")
    uom = fields.String(attribute="product.unit_of_measure", dump_only=True)

    def get_image_url(self, obj):
        from core.libs.azure_blob import get_sas_url

        if obj.product and obj.product.image_url:
            return get_sas_url(obj.product.image_url, is_image=True)
        return None


class PurchaseListSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PurchaseList
        load_instance = True
        include_relationships = True
        exclude = ("transactions",)

    type_name = fields.String(attribute="type.name", dump_only=True)
    reason_name = fields.String(attribute="reason.name", dump_only=True)
    location_name = fields.String(attribute="location.name", dump_only=True)
    department_name = fields.String(attribute="department.name", dump_only=True)
    created_by_name = fields.String(attribute="created_by.name", dump_only=True)
    creator_name = fields.Method("get_creator_name")
    approved_by_name = fields.String(attribute="approved_by.name", dump_only=True)
    items = ma.Nested(PurchaseListItemSchema, many=True)

    def get_creator_name(self, obj):
        if obj.created_by and obj.created_by.email:
            return obj.created_by.email.split("@")[0].split(".")[0].lower()
        return "Unknown"


class PurchaseListSummarySchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PurchaseList
        load_instance = True
        exclude = ("items",)

    type_name = fields.String(attribute="type.name", dump_only=True)
    reason_name = fields.String(attribute="reason.name", dump_only=True)
    location_name = fields.String(attribute="location.name", dump_only=True)
    department_name = fields.String(attribute="department.name", dump_only=True)
    created_by_name = fields.String(attribute="created_by.name", dump_only=True)
    creator_name = fields.Method("get_creator_name")
    approved_by_name = fields.String(attribute="approved_by.name", dump_only=True)

    def get_creator_name(self, obj):
        if obj.created_by and obj.created_by.email:
            return obj.created_by.email.split("@")[0]
        return "Unknown"

    # NEW: Include vendor info from transactions
    vendor_ids = fields.Method("get_vendor_ids")

    def get_vendor_ids(self, obj):
        # Use the relationship to avoid N+1 queries if preloaded
        return [
            {"vendor_id": t.vendor_id, "is_provisional": t.is_provisional_vendor}
            for t in obj.transactions
        ]


class PurchaseListTransactionItemSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PurchaseListTransactionItem
        load_instance = True
        include_fk = True

    sku = fields.String(attribute="purchase_list_item.product.sku", dump_only=True)
    product_name = fields.String(
        attribute="purchase_list_item.product.name", dump_only=True
    )
    image_url = fields.Method("get_image_url")

    def get_image_url(self, obj):
        from core.libs.azure_blob import get_sas_url

        if (
            obj.purchase_list_item
            and obj.purchase_list_item.product
            and obj.purchase_list_item.product.image_url
        ):
            return get_sas_url(obj.purchase_list_item.product.image_url, is_image=True)
        return None


class PurchaseListTransactionSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PurchaseListTransaction
        load_instance = True

    details = ma.Nested(PurchaseListTransactionItemSchema, many=True)
    vendor_name = fields.Method("get_vendor_name")
    pr_id = fields.Integer(dump_only=True)

    def get_vendor_name(self, obj):
        if hasattr(obj, "_preloaded_vendor_name"):
            return obj._preloaded_vendor_name

        if obj.is_provisional_vendor:
            vendor = ProvisionalVendor.query.get(obj.vendor_id)
            return vendor.name if vendor else "Unknown"
        else:
            from core.models.user.user import User

            vendor = User.query.get(obj.vendor_id)
            return vendor.name if vendor else "Unknown"


# Instance exports
purchase_list_schema = PurchaseListSchema()
purchase_lists_schema = PurchaseListSummarySchema(many=True)
purchase_list_item_schema = PurchaseListItemSchema()
purchase_list_items_schema = PurchaseListItemSchema(many=True)
provisional_vendor_schema = ProvisionalVendorSchema()
provisional_vendors_schema = ProvisionalVendorSchema(many=True)
purchase_list_transaction_schema = PurchaseListTransactionSchema()
purchase_list_transactions_schema = PurchaseListTransactionSchema(many=True)
