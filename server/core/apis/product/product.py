import datetime

from core import db, cache
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.libs.api import require_api_key, require_stock_upload_api_key
from core.models.product.product import (
    Product,
    ProductFabric,
    ProductTag,
    TypeEnum,
    ProductProcurementType,
)
from core.models.product.bombing import ProductBombing
from core.models.product.tag import Tag
from flask import Blueprint, request, url_for

from core.libs.bulk_import import bulk_import_products
from core.libs.bulk_export import bulk_export_products
from core.libs.bulk_stock_update import bulk_update_stock_levels
from core.models.product.product import ProductPreferredVendor

from .schemas import product_schema, products_schema, sku_products_schema

from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
    ensure_multi_folder,
)
from core.libs.helpers import safe_filename
import os

from uuid import uuid4
import os
import io
import pandas as pd

product_resources = Blueprint("product_resources", __name__)


@product_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new product using the request."""
    payload = request.get_json()
    print(payload)

    # Required fields
    sku = payload.get("sku")
    barcode = payload.get("barcode")
    # name = payload.get("name")
    # image_url = payload.get("image_url", "")
    # mrp = payload.get("mrp")
    # asp = payload.get("asp")
    print(f"sku: {sku}, barcode: {barcode}")
    if not sku:
        return APIResponse.respond({"message": "sku and image_url are required"}, 400)

    if Product.get_by_barcode(barcode) and barcode != None:
        return APIResponse.respond(
            {"message": f"Barcode: {barcode} already exists"}, 409
        )
    elif Product.get_by_sku(sku):
        return APIResponse.respond({"message": f"sku: {sku} already exists"}, 409)
    try:
        # List of valid columns to dynamically set
        model_fields = {
            column.name
            for column in Product.__table__.columns
            if column.name not in ("id", "created_by", "updated_by", "created_at")
        }

        # Initialize product with required fields
        product = Product(
            sku=sku,
            created_by=user_id,
            updated_by=user_id,
            min_batch_qty=payload.get("min_batch_qty", 1)
        )

        # Dynamically set all other allowed fields from payload
        for key, value in payload.items():
            if key in model_fields and hasattr(product, key):
                # Ensure we don't save empty strings for numeric fields
                if key == "min_batch_qty" and (value == "" or value is None):
                    setattr(product, key, 1)
                else:
                    setattr(product, key, value)

        db.session.add(product)
        db.session.flush()  # Ensure `product.id` is available before M2M inserts
        # is_bundle = payload.get("is_bundle", False)
        # if is_bundle:
        #     # For a newly created bundle, we rely on the EDIT endpoint to enforce BOM presence,
        #     # but we can prevent creating a bundle product that is NOT a Finished Good itself
        #     # (though the model structure suggests the bundle is a 'Product', usually a Finished Good).
        #     # The more critical check is in /edit when status changes or when BOM is added/modified.
        #     pass
        # Handle Many-to-Many: Fabrics
        fabric_ids = payload.get("fabricIds", [])
        for fid in fabric_ids:
            db.session.add(ProductFabric(product_id=product.id, fabric_id=fid))

        # Handle Many-to-Many: Tags
        tag_ids = payload.get("tagIds", [])
        for tid in tag_ids:
            db.session.add(ProductTag(product_id=product.id, tag_id=tid))

            # Handle Many-to-Many: Preferred Vendors
        vendor_ids = payload.get("preferred_vendor_ids", [])
        for vid in vendor_ids:
            db.session.add(ProductPreferredVendor(product_id=product.id, vendor_id=vid))

        # Handle Many-to-Many: Procurement Types
        procurement_type_ids = payload.get("procurement_type_ids", [])
        for pt_id in procurement_type_ids:
            db.session.add(
                ProductProcurementType(product_id=product.id, procurement_type_id=pt_id)
            )

        db.session.commit()
        cache.clear()

        return APIResponse.respond(product_schema.dump(product), 200)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


import re


@product_resources.route("/rm-list-fast", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def list_rm_fast(user_id, user_role):
    """Optimized API to get RM list + next sequence."""
    category_id = request.args.get("category_id")
    if not category_id:
        return APIResponse.respond({"message": "rm_category_id is required"}, 400)

    try:
        # Call the fast model method
        data = Product.get_raw_materials_fast(category_id=int(category_id))
        print("raw data..........",data)

        if not data["products"]:
            return APIResponse.respond({"products": [], "next_sequence": "001"}, 200)

        return APIResponse.respond(data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit an existing product, using id."""
    payload = request.get_json()
    print("Product payload", payload)
    product_id = payload.get("id")
    if not product_id:
        return APIResponse.respond({"message": "Product ID is required"}, 400)

    product = Product.get_by_id(product_id)
    if not product:
        return APIResponse.respond({"message": "Product does not exist"}, 404)

    payload.pop("id", None)
    payload["updated_by"] = user_id

    # --- Step 1: Filter out only column fields ---
    column_keys = {col.name for col in Product.__table__.columns}
    column_data = {k: v for k, v in payload.items() if k in column_keys}

    # --- Step 1.5: Convert "null"/"" to None for DB compatibility ---
    for key in column_data:
        if isinstance(column_data[key], str) and column_data[key].lower() == "null":
            column_data[key] = None
        elif column_data[key] == "":
            column_data[key] = None
    # --- NEW: Ensure min_batch_qty is never null/zero ---
    if "min_batch_qty" in column_data:
        val = column_data["min_batch_qty"]
        if val is None or (isinstance(val, (int, float)) and val <= 0):
            column_data["min_batch_qty"] = 1
    try:
        # --- Step 2: Update basic fields using ORM ---
        for key, value in column_data.items():
            setattr(product, key, value)
        is_bundle_intended = column_data.get("is_bundle", product.is_bundle)
        if is_bundle_intended:
            # We assume ProductBombing.has_components is available for efficiency
            if not ProductBombing.has_components(product.id):
                db.session.rollback()  # Rollback the product update before error
                return APIResponse.respond(
                    {
                        "message": "Bundle product must have at least one component (BOM entry)."
                    },
                    400,
                )
                pass

            # Check 2: Finished Goods Type (All components must be Finished Goods)
            component_skus = ProductBombing.get_component_skus(product.id)

            # Assuming Product.get_type_by_skus(skus) is implemented in Product model
            sku_types = Product.get_type_by_skus(component_skus)

            for sku, product_type in sku_types.items():
                allowed_types = [
                    TypeEnum.finished_goods.value,
                    TypeEnum.packaging.value,
                ]
                if product_type.value not in allowed_types:
                    db.session.rollback()  # Rollback the product update before error
                    return APIResponse.respond(
                        {
                            "message": f"Component SKU '{sku}' is a '{product_type.value}' product. Bundles can only contain Finished Goods or Packaging."
                        },
                        400,
                    )

        # --- Step 3: Handle relationships separately ---
        new_links = []
        # Fabrics (many-to-many via association table)
        if "fabricIds" in payload:
            from core.models.product.fabric import Fabric

            fabrics = Fabric.query.filter(Fabric.id.in_(payload["fabricIds"])).all()
            product.fabric_links = [ProductFabric(fabric=f) for f in fabrics]

        if "tagIds" in payload:
            from core.models.product.tag import Tag

            tags = Tag.query.filter(Tag.id.in_(payload["tagIds"])).all()
            product.tag_links = [ProductTag(tag=t) for t in tags]
        if "preferred_vendor_ids" in payload:
            from core.models.user.user import User

            new_vendor_ids = payload["preferred_vendor_ids"]

            ProductPreferredVendor.query.filter_by(product_id=product.id).delete()
            new_links = []
            if new_vendor_ids:
                # This query validates that all vendor IDs actually exist
                vendors = User.query.filter(User.id.in_(new_vendor_ids)).all()

                # Create the new association objects and add them to the session
                # We set both `product` and `vendor` manually.
                new_links = [
                    ProductPreferredVendor(product=product, vendor=v) for v in vendors
                ]
        db.session.add_all(new_links)

        if "procurement_type_ids" in payload:
            from core.models.product.product import ProcurementType

            new_procurement_type_ids = payload["procurement_type_ids"]

            # --- THE FIX ---
            # 1. Delete all existing procurement links for this product
            ProductProcurementType.query.filter_by(product_id=product.id).delete()

            # 2. Create and add the new links
            new_procurement_links = []
            if new_procurement_type_ids:
                # 3. Get the ProcurementType objects to link
                procurement_types = ProcurementType.query.filter(
                    ProcurementType.id.in_(new_procurement_type_ids)
                ).all()

                # 4. Create the new association objects
                new_procurement_links = [
                    ProductProcurementType(product=product, procurement_type=pt)
                    for pt in procurement_types
                ]

            # 5. Add them all to the session
            db.session.add_all(new_procurement_links)
            # --- END OF FIX ---

        db.session.commit()
        cache.clear()
        return APIResponse.respond(product_schema.dump(product), 200)

    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_resources.route("/delete", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role):
    """Delete a product, using id."""
    product_id = request.get_json()["id"]
    product = Product.get_by_id(product_id)
    try:
        if not product:
            return APIResponse.respond({"message": "Product does not exist"}, 403)
        db.session.delete(product)
        db.session.commit()
        cache.clear()
        return APIResponse.respond(
            {"message": f"product: {product.name} is deleted"}, 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=True, error=e)


@product_resources.route("/get", methods=["GET"], strict_slashes=False)
@check_jwt
def get(user_id, user_role):
    """Get a single product's details by ID."""
    product_id = request.args.get("id")
    try:
        product = Product.get_by_id(product_id)
        if not product:
            return APIResponse.respond({"message": "Product does not exist"}, 403)
        product_data = product_schema.dump(product)
        product_data["min_batch_qty"] = product.min_batch_qty if product.min_batch_qty is not None else 1
        product_data["preferred_vendor_ids"] = [v.id for v in product.preferred_vendors]
        product_data["procurement_type_ids"] = [
            pt.id for pt in product.procurement_types
        ]
        privileged_roles = [1, 7]

        # Check if the current user's role is NOT in the privileged list
        if user_role not in privileged_roles:
            # Define the sensitive fields you want to remove
            sensitive_fields = ["cop", "landing_price", "cogs"]

            # Loop through and remove each sensitive field from the data
            for field in sensitive_fields:
                product_data.pop(field, None)  # .pop() safely removes a key
        print(product_data)
        return APIResponse.respond(product_data, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 9])
#@cache.cached(timeout=1800, key_prefix="all_products_v2")  # 🔥 Enable later
def list_all_products(user_id, user_role):

    try:
        products = Product.get_all_sku_uom_fast()

        if not products:
            return APIResponse.respond({"message": "No Products in Database"}, 204)

        return APIResponse.respond(products, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=900, key_prefix="products",query_string=True)
def list_products(user_id, user_role):
    """List all products with optional search and pagination."""
    try:
        page = request.args.get("page", 1, type=int)
        per_page = request.args.get("per_page", 10, type=int)
        search_term = request.args.get("search", "", type=str).strip()

        # Validation for page and per_page
        if page < 1:
            return APIResponse.respond(
                {"message": "Page must be a positive integer."}, 400
            )

        if per_page < 1 or per_page > 100:
            return APIResponse.respond(
                {"message": "Per page must be between 1 and 100."}, 400
            )

        # Base query
        products_query = Product.query.order_by(db.asc(Product.sku))
        # Apply search filter if search term exists
        if search_term:
            products_query = (
                products_query.join(Product.tag_links, isouter=True)
                .join(ProductTag.tag, isouter=True)
                .filter(
                    db.or_(
                        Product.name.ilike(f"%{search_term}%"),
                        Product.sku.ilike(f"%{search_term}%"),
                        Tag.name.ilike(f"%{search_term}%"),
                        # Add more fields as needed
                    )
                )
                .distinct()
            )

        # Paginate
        paginated_products = products_query.paginate(
            page=page, per_page=per_page, error_out=False
        )

        if not paginated_products.items:
            return APIResponse.respond(
                {
                    "message": (
                        "Page number exceeds available pages"
                        if page > 1
                        else "No products match the search term."
                    )
                },
                404 if page > 1 else 204,
            )

        # Prepare response
        # Deduplicate by product ID
        unique_products = {
            product.id: product for product in paginated_products.items
        }.values()

        # Prepare response
        response = {
            "products": products_schema.dump(unique_products),
            "pagination": {
                "total_items": paginated_products.total,
                "total_pages": paginated_products.pages,
                "current_page": page,
                "per_page": per_page,
                "has_next": paginated_products.has_next,
                "has_prev": paginated_products.has_prev,
            },
        }

        # Add pagination links
        if paginated_products.has_next:
            response["pagination"]["next_page"] = url_for(
                "product_resources.list_products",
                page=page + 1,
                per_page=per_page,
                search=search_term,
                _external=True,
            )
        if paginated_products.has_prev:
            response["pagination"]["prev_page"] = url_for(
                "product_resources.list_products",
                page=page - 1,
                per_page=per_page,
                search=search_term,
                _external=True,
            )

        return APIResponse.respond(response, 200)

    except Exception as e:
        # Log specific error
        HDCoError.server_error(rollback_db=False, error=e)
        return APIResponse.respond({"message": "Internal Server Error"}, 500)

@product_resources.route("/bulk-update-bins", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_update_bins(user_id, user_role):
    """
    Permanent Solution: Bulk update Bins, Categories, and Types via Excel/CSV.
    """
    file = request.files.get("file")
    print(f"Received file: {file.filename if file else 'No file'} from user_id: {user_id}")
    if not file:
        return APIResponse.respond({"message": "No file provided"}, 400)

    # 1. Validate File Extension
    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ['.xlsx', '.xls', '.csv']:
        return APIResponse.respond({"message": "Invalid file format. Please upload .xlsx or .csv"}, 400)

    try:
        # 2. Read File into Memory
        file_content = file.read()
        in_memory_file = io.BytesIO(file_content)
        
        if ext == '.csv':
            df = pd.read_csv(in_memory_file)
        else:
            df = pd.read_excel(in_memory_file, engine='openpyxl')

        # Normalize headers: remove spaces and lowercase everything
        df.columns = [str(c).lower().strip() for c in df.columns]
        
        # Identify Columns (Flexible naming)
        sku_col = next((c for c in df.columns if c in ['sku', 'rm_sku', 'sku_code', 'item_code']), None)
        bin_col = next((c for c in df.columns if c in ['bin', 'rm_bin', 'location']), None)
        name_col = next((c for c in df.columns if c in ['name', 'product_name', 'description']), None)

        print(f"Identified Columns - SKU: {sku_col}, BIN: {bin_col}, Name: {name_col}")

        if not sku_col or not bin_col:
            return APIResponse.respond({
                "message": f"Missing required columns. Found: {list(df.columns)}. Need: [sku] and [bin]"
            }, 400)

        # 3. Optimization: Bulk Fetch Products in ONE query
        excel_skus = df[sku_col].dropna().astype(str).str.strip().unique().tolist()
        existing_products = Product.query.filter(Product.sku.in_(excel_skus)).all()
        
        # Create a lookup map for O(1) speed
        product_map = {p.sku.strip(): p for p in existing_products}

        updated_count = 0
        skipped_skus = []

        # 4. Process the data
        for _, row in df.iterrows():
            sku_val = str(row[sku_col]).strip() if pd.notna(row[sku_col]) else None
            bin_val = str(row[bin_col]).strip() if pd.notna(row[bin_col]) else None
            name_val = str(row[name_col]).strip() if name_col and pd.notna(row[name_col]) else None

            if not sku_val or sku_val.lower() == 'nan':
                continue

            product = product_map.get(sku_val)
            
            if product:
                # Update bin and metadata
                product.rm_bin = bin_val
                product.updated_by = user_id
                
                # Ensure it remains a Raw Material for your Fast-Fetch API
                product.type = 'raw_material' 
                
                # Optional: Force category if needed (e.g., Category 50 for Fabrics)
                # if "fabric" in str(product.sku).lower():
                #     product.rm_category_id = 50

                # Update Name only if provided in Excel
                if name_val:
                    product.name = name_val
                
                updated_count += 1
            else:
                skipped_skus.append(sku_val)

        # 5. Save Changes to Database
        db.session.commit()

        # 6. Archive to OneDrive (Audit Trail)
        
            # We don't return 500 here because the DB update already succeeded

        return APIResponse.respond({
            "message": f"Successfully updated {updated_count} items.",
            "updated_count": updated_count,
            "skipped_count": len(skipped_skus),
            "skipped_skus": skipped_skus
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))
        

@product_resources.route("/import", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def import_bulk_import(user_id, user_role):
    return bulk_import_products(user_id, user_role)


@product_resources.route("/export", methods=["GET"], strict_slashes=False)
@require_api_key
def bulk_export_excel():
    return bulk_export_products()


@product_resources.route("/export-jwt", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def bulk_export(user_id, user_roles):
    return bulk_export_products()


@product_resources.route("/bulk-update-stock", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 7])  # Or whichever roles should have access
def update_stock(user_id, user_role):
    """Bulk update stock levels from a CSV file."""
    return bulk_update_stock_levels()


@product_resources.route("/direct-stock-upload", methods=["POST"], strict_slashes=False)
@require_stock_upload_api_key
def update_stock_via_api():
    return bulk_update_stock_levels()


@product_resources.route("/ids", methods=["GET"], strict_slashes=False)
@check_jwt
def get_products_by_ids(user_id, user_role):
    """Get products by a list of IDs provided by query params."""
    try:
        ids_all = request.args.get("ids")
        print("IDs received:", ids_all)
        if not ids_all:
            return APIResponse.respond({"message": "Missing IDs query parameter"}, 400)

        try:
            ids = [int(id_str) for id_str in ids_all.split(",")]
        except:
            return APIResponse.respond({"message": "Invalid IDs format"}, 400)

        # Fetch all matching products
        products = Product.query.filter(Product.id.in_(ids)).all()

        # Sort products based on the order in `ids`
        products_by_id = {product.id: product for product in products}
        sorted_products = [products_by_id[id_] for id_ in ids if id_ in products_by_id]

        if not sorted_products:
            return APIResponse.respond({"message": "No products in database"}, 204)

        return APIResponse.respond(products_schema.dump(sorted_products), 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route("/types", methods=["GET"], strict_slashes=False)
@check_jwt
@cache.cached(timeout=3600, key_prefix="product_types")
def get_product_types(user_id, user_role):
    """Gets a list of all available product types from the enum."""
    try:
        # Create a list from the names of the enum members (e.g., 'finished_goods')
        type_list = [t.name for t in TypeEnum]
        return APIResponse.respond(type_list, 200)
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)


@product_resources.route(
    "/upload-techfile/<int:product_id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
def upload_product_file(user_id, user_role, product_id):
    try:
        # -------------------------------------------------
        # 1️⃣ Validate File
        # -------------------------------------------------
        file = request.files.get("file")

        print("DEBUG file:", file)
        print("DEBUG filename:", file.filename if file else None)
        if not file:
            return APIResponse.respond({"message": "File not provided"}, 400)

        allowed_extensions = ("jpg", "jpeg", "png", "pdf", "webp")
        if not file.filename.lower().endswith(allowed_extensions):
            return APIResponse.respond({"message": "Invalid file type"}, 400)

        # -------------------------------------------------
        # 2️⃣ Fetch Product
        # -------------------------------------------------
        product = Product.query.get(product_id)
        if not product:
            return APIResponse.respond({"message": "Invalid product_id"}, 404)

        # -------------------------------------------------
        # 3️⃣ TEMP SAVE FILE
        # -------------------------------------------------
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)

        temp_filename = f"{uuid4().hex}_{safe_filename(file.filename)}"
        temp_path = os.path.join(temp_dir, temp_filename)
        file.save(temp_path)

        # -------------------------------------------------
        # 4️⃣ Upload to OneDrive
        # -------------------------------------------------
        token = get_token()

        folder_id = ensure_multi_folder(token, "products", f"product_{product_id}")

        uploaded_item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=safe_filename(file.filename),
        )

        public_link = get_public_link(token, uploaded_item_id)
        view_url = public_link["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        # -------------------------------------------------
        # 5️⃣ Cleanup Temp File
        # -------------------------------------------------
        try:
            os.remove(temp_path)
        except Exception:
            pass

        # -------------------------------------------------
        # 6️⃣ Update Product
        # -------------------------------------------------
        product.techpack_pdf_url = view_url
        product.techpack_pdf_filename = file.filename
        product.techpack_pdf_onedrive_id = uploaded_item_id
        product.updated_by = user_id

        db.session.commit()

        # -------------------------------------------------
        # 7️⃣ Response
        # -------------------------------------------------
        return APIResponse.respond(
            {
                "message": "Product file uploaded successfully",
                "product_id": product_id,
                "file": {
                    "view_url": view_url,
                    "download_url": download_url,
                    "filename": file.filename,
                    "onedrive_id": uploaded_item_id,
                },
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
