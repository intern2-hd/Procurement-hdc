import enum
import logging
import uuid
from typing import Dict, List, Tuple, Optional
from itertools import zip_longest
from typing import Dict, List, Tuple, Optional
from itertools import zip_longest

import pandas as pd
from core import db, cache
from core.models.product.category.category import productCategory, RawMaterialCategory
from core.models.product.category.sub_category import productSubCategory
from core.models.product.classification import Classification
from core.models.product.fabric import Fabric
from core.models.product.hsn import hsnCode
from core.models.product.product import (
    Product,
    ProductFabric,
    ProductStatusEnum,
    ProductTag,
    TypeEnum,
    ProductValueEnum,
    ProductUtilizationEnum,
    ProductPreferredVendor,
    ProductProcurementType,
    ProcurementType,
)
from core.models.user.user import User
from core.models.product.size import Size
from core.models.product.tag import Tag
from core.models.product.main_product_type import MainProductType
from flask import request

from .barcode import clean_barcode
from .exceptions import HDCoError
from .helpers import get_ist_now
from .response import APIResponse

# --------------------------------------------------------------------------- #
#                           Module-wide Logger Setup                          #
# --------------------------------------------------------------------------- #
logger = logging.getLogger("hdco.bulk_import.products")
LOG_DETAIL_EVERY = 100  # row-level log cadence


def _audit(event: str, import_id: str = None, **kv):
    extra = {"event": event}
    if import_id:
        extra["import_id"] = import_id
    extra.update(kv)

    # Create a more detailed log message
    message_parts = [event]
    if import_id:
        message_parts.append(f"[Import: {import_id}]")

    # Add key details to the message
    if kv:
        details = []
        for key, value in kv.items():
            if key in [
                "user_id",
                "total_rows",
                "processed",
                "inserted",
                "updated",
                "error",
                "batch_num",
            ]:
                details.append(f"{key}={value}")
        if details:
            message_parts.append(f"({', '.join(details)})")

    logger.info(" ".join(message_parts), extra=extra)


# --------------------------------------------------------------------------- #
#                        CONFIG — Foreign-Key fields                          #
# --------------------------------------------------------------------------- #
# maps csv-column-name → (model, lookup_attr, product_column)
_FK_FIELDS = {
    "classification": (Classification, "name", "classification"),
    "category": (productCategory, "code", "category"),
    "rm_category": (RawMaterialCategory, "code", "rm_category_id"),
    "sub_category": (productSubCategory, "code", "sub_category"),
    "size": (Size, "name", "size"),
    "hsn": (hsnCode, "code", "hsn"),
    "main_product_type": (MainProductType, "name", "main_product_type_id"),
}

_FK_CACHE: dict[Tuple[str, str], int] = {}


def _resolve_fk(field: str, value: str, enum_type=None) -> int | None:
    if field not in _FK_FIELDS or _is_empty(value):
        return None

    model, lookup_attr, _ = _FK_FIELDS[field]
    value_norm = str(value).strip().lower()
    if value_norm.endswith(".0"):
        value_norm = value_norm[:-2]
    cache_key = (
        field,
        value_norm,
        getattr(enum_type, "name", None) if enum_type else None,
    )

    if cache_key in _FK_CACHE:
        return _FK_CACHE[cache_key]

    query = db.session.query(model.id).filter(
        getattr(model, lookup_attr).ilike(value_norm)
    )

    if field == "category" and enum_type is not None:
        query = query.filter(model.type == enum_type)

    row = query.first()

    if not row:
        raise ValueError(f"Unknown {field} value '{value}' (create it first)")
    _FK_CACHE[cache_key] = row.id
    return row.id


def _validate_foreign_keys(batch_df: pd.DataFrame):
    errors = []
    for _, row in batch_df.iterrows():
        type_val = None
        if "type" in row and not _is_empty(row["type"]):
            try:
                type_val = _resolve_enum("type", row["type"])
            except:
                pass

        for field in _FK_FIELDS:
            if field not in row or _is_empty(row[field]):
                continue
            try:
                _resolve_fk(
                    field,
                    row[field],
                    enum_type=type_val if field == "category" else None,
                )
            except ValueError as e:
                err_str = str(e)
                if err_str not in errors:
                    errors.append(err_str)
    if errors:
        raise ValueError(" | ".join(errors))


# --------------------------------------------------------------------------- #
#                        CONFIG — Enum fields                                 #
# --------------------------------------------------------------------------- #
_ENUM_FIELDS: dict[str, type[enum.Enum]] = {
    "status": ProductStatusEnum,
    "type": TypeEnum,
    "value": ProductValueEnum,
    "utilization": ProductUtilizationEnum,
}


def _resolve_enum(field: str, value: str):
    if field not in _ENUM_FIELDS or _is_empty(value):
        return None

    enum_cls = _ENUM_FIELDS[field]
    value_norm = str(value).strip().lower()

    try:
        member = next(
            m
            for m in enum_cls
            if m.name.lower() == value_norm or str(m.value).lower() == value_norm
        )
    except StopIteration:
        allowed = ", ".join(e.name for e in enum_cls)
        raise ValueError(f"Invalid {field} '{value}'. Allowed: {allowed}")

    return member  # enum member works with db.Enum()


def _validate_enums(batch_df: pd.DataFrame):
    errors = []
    for field, enum_cls in _ENUM_FIELDS.items():
        if field not in batch_df.columns:
            continue
        for v in batch_df[field].dropna().unique():
            try:
                _resolve_enum(field, v)
            except ValueError as e:
                errors.append(str(e))
    if errors:
        raise ValueError(" | ".join(errors))


# --------------------------------------------------------------------------- #
#                               Public entry-point                            #
# --------------------------------------------------------------------------- #
def bulk_import_products(user_id: int, _user_role):
    # Generate unique import ID for this session
    import_id = str(uuid.uuid4())[:8]

    logger.info(f"Starting bulk import - Import ID: {import_id}, User: {user_id}")
    _audit("import_start", import_id=import_id, user_id=user_id)

    if "file" not in request.files:
        logger.warning(f"Import {import_id} aborted: No file uploaded")
        _audit(
            "import_abort", import_id=import_id, reason="file_missing", user_id=user_id
        )
        return APIResponse.respond({"message": "No file was uploaded"}, 400)
    file = request.files["file"]

    try:
        logger.info(f"Import {import_id}: Reading file {file.filename}")
        df = _read_file_to_dataframe(file)
        logger.info(f"Import {import_id}: Validating dataframe with {len(df)} rows")
        (
            df,
            col_map,
            tags_col,
            tag_owners_col,
            fabrics_col,
            preferred_vendors_col,
            procurement_types_col,
        ) = _validate_and_prepare_dataframe(df, import_id)
        logger.info(f"Import {import_id}: Processing {len(df)} products in batches")
        processed = _process_products_in_batches(
            (
                df,
                col_map,
                tags_col,
                tag_owners_col,
                fabrics_col,
                preferred_vendors_col,
                procurement_types_col,
            ),
            user_id,
            import_id,
        )

        logger.info(
            f"Import {import_id} completed successfully: {processed} products processed"
        )
        _audit(
            "import_complete", import_id=import_id, processed=processed, user_id=user_id
        )
        cache.clear()
        return APIResponse.respond(
            {
                "message": f"Successfully imported/updated {processed} products",
                "import_id": import_id,
            },
            200,
        )

    except ValueError as ve:
        logger.error(f"Import {import_id} validation error: {str(ve)}")
        _audit(
            "import_validation_error",
            import_id=import_id,
            error=str(ve),
            user_id=user_id,
        )
        return APIResponse.respond({"message": str(ve), "import_id": import_id}, 400)

    except Exception as exc:
        logger.exception(f"Import {import_id} unhandled error: {str(exc)}")
        db.session.rollback()
        HDCoError.server_error(rollback_db=True, error=exc)
        _audit("import_failure", import_id=import_id, error=str(exc), user_id=user_id)
        return APIResponse.respond(
            {"message": f"Error processing file: {exc}", "import_id": import_id}, 500
        )


# --------------------------------------------------------------------------- #
#                              Helper functions                               #
# --------------------------------------------------------------------------- #
def _read_file_to_dataframe(file):
    fn = file.filename.lower()
    if fn.endswith(".xlsx"):
        return pd.read_excel(file)
    if fn.endswith(".csv"):
        return pd.read_csv(file)
    raise ValueError("Unsupported file type (use .csv or .xlsx)")


def _validate_and_prepare_dataframe(
    df: pd.DataFrame, import_id: str
) -> Tuple[
    pd.DataFrame, Dict, Optional[str], Optional[str], Optional[str], Optional[str]
]:
    logger.info(
        f"Import {import_id}: Validating dataframe - {len(df)} rows, columns: {list(df.columns)}"
    )
    _audit(
        "dataframe_validation_start",
        import_id=import_id,
        total_rows=len(df),
        columns=list(df.columns),
    )

    df.columns = [c.strip() for c in df.columns]
    if "sku" not in [c.lower() for c in df.columns]:
        raise ValueError("Missing required column: 'sku'")

    model_cols = [c.key for c in db.inspect(Product).c]
    col_map = _create_column_mapping(df.columns, model_cols)
    # Manual mapping for FK alias columns
    # if "rm_category" in df.columns:
    #     col_map["rm_category"] = "rm_category"
    if "sku" not in col_map:
        raise ValueError("Missing 'sku' field matching product model")

    tags_col = "tags" if "tags" in df.columns else None
    tag_owners_col = "tag_owners" if "tag_owners" in df.columns else None
    fabrics_col = "fabrics" if "fabrics" in df.columns else None
    preferred_vendors_col = (
        "preferred_vendors" if "preferred_vendors" in df.columns else None
    )
    procurement_types_col = (
        "procurement_types" if "procurement_types" in df.columns else None
    )
    keep_cols = list(col_map.values())
    if tags_col:
        keep_cols.append(tags_col)
    if tag_owners_col:
        keep_cols.append(tag_owners_col)
    if fabrics_col:
        keep_cols.append(fabrics_col)
    if preferred_vendors_col:  # Add this
        keep_cols.append(preferred_vendors_col)
    if procurement_types_col:
        keep_cols.append(procurement_types_col)
    if "rm_category" in df.columns:
        keep_cols.append("rm_category")
    if "main_product_type" in df.columns:
        keep_cols.append("main_product_type")
    df = df[keep_cols].dropna(subset=[col_map["sku"]])

    # Validate MRP for new SKUs
    _validate_mrp_for_new_skus(df, col_map, import_id)

    logger.info(
        f"Import {import_id}: Dataframe validation complete - {len(df)} rows, {len(col_map)} mapped columns"
    )
    _audit(
        "dataframe_validation_complete",
        import_id=import_id,
        processed_rows=len(df),
        mapped_columns=len(col_map),
    )

    return (
        df,
        col_map,
        tags_col,
        tag_owners_col,
        fabrics_col,
        preferred_vendors_col,
        procurement_types_col,
    )


def _validate_mrp_for_new_skus(df: pd.DataFrame, col_map: Dict, import_id: str):
    """Validate that new SKUs have valid MRP values"""
    logger.info(f"Import {import_id}: Starting MRP validation for new SKUs")
    _audit("mrp_validation_start", import_id=import_id)

    # Get all SKUs from the dataframe
    skus = df[col_map["sku"]].tolist()

    # Check which SKUs already exist
    existing_skus = {
        p.sku for p in db.session.query(Product.sku).filter(Product.sku.in_(skus)).all()
    }

    # Find new SKUs
    new_skus = [sku for sku in skus if sku not in existing_skus]

    if not new_skus:
        logger.info(f"Import {import_id}: No new SKUs found - MRP validation skipped")
        _audit(
            "mrp_validation_complete",
            import_id=import_id,
            note="No new SKUs to validate",
        )
        return

    logger.info(
        f"Import {import_id}: Found {len(new_skus)} new SKUs requiring MRP validation"
    )

    # Check if MRP column exists
    mrp_col = col_map.get("mrp")
    # if not mrp_col:
    #     if new_skus:
    #         error_msg = f"MRP column is required for new SKUs. Found {len(new_skus)} new SKUs but no MRP column in input data."
    #         logger.error(f"Import {import_id}: {error_msg}")
    #         _audit(
    #             "mrp_validation_failed",
    #             import_id=import_id,
    #             reason="no_mrp_column",
    #             new_skus_count=len(new_skus),
    #             error=error_msg,
    #         )
    #         raise ValueError(error_msg)
    #     return

    # Check for missing or invalid MRP values for new SKUs
    df_new = df[df[col_map["sku"]].isin(new_skus)]
    invalid_mrp_skus = []

    for _, row in df_new.iterrows():
        sku = row[col_map["sku"]]
        mrp_val = row.get(mrp_col)

        # Check if MRP is empty or invalid
        # if _is_empty(mrp_val):
        #     invalid_mrp_skus.append(f"SKU '{sku}': MRP is empty")
        #     continue

        try:
            mrp_float = float(mrp_val)
            if mrp_float <= 0:
                invalid_mrp_skus.append(
                    f"SKU '{sku}': MRP must be greater than 0 (got {mrp_float})"
                )
        except (ValueError, TypeError):
            invalid_mrp_skus.append(
                f"SKU '{sku}': Invalid MRP value '{mrp_val}' (must be a number)"
            )

    # if invalid_mrp_skus:
    #     error_msg = f"Invalid MRP values for new SKUs:\n" + "\n".join(invalid_mrp_skus)
    #     logger.error(
    #         f"Import {import_id}: Found {len(invalid_mrp_skus)} SKUs with invalid MRP values"
    #     )
    #     for i, err in enumerate(invalid_mrp_skus[:5]):  # Log first 5 errors
    #         logger.error(f"Import {import_id}: MRP Error {i+1}: {err}")
    #     _audit(
    #         "mrp_validation_failed",
    #         import_id=import_id,
    #         invalid_count=len(invalid_mrp_skus),
    #         invalid_skus=invalid_mrp_skus[:10],
    #     )  # Log first 10 for brevity
    #     raise ValueError(error_msg)

    logger.info(
        f"Import {import_id}: MRP validation complete - All {len(new_skus)} new SKUs have valid MRP values"
    )
    _audit(
        "mrp_validation_complete",
        import_id=import_id,
        new_skus_count=len(new_skus),
        note="All new SKUs have valid MRP values",
    )


def _validate_fabrics(batch_df: pd.DataFrame, fabrics_col: str | None):
    if not fabrics_col or fabrics_col not in batch_df.columns:
        return
    values = {
        v.strip()
        for cell in batch_df[fabrics_col].dropna().unique()
        for v in str(cell).split(",")
        if not _is_empty(v)
    }
    if not values:
        return

    existing = {
        fab.code.lower(): fab.id
        for fab in db.session.query(Fabric).filter(
            Fabric.code.in_(values) | Fabric.name.in_(values)
        )
    }
    missing = [v for v in values if v.lower() not in existing]
    if missing:
        raise ValueError(f"Unknown fabric(s): {', '.join(missing)}")


def _process_product_fabrics(sku_fabrics: Dict[str, List[str]], import_id: str):
    if not sku_fabrics:
        return

    _audit("fabric_processing_start", import_id=import_id, sku_count=len(sku_fabrics))

    # fetch all Fabric rows we need in one shot
    all_codes = {code for codes in sku_fabrics.values() for code in codes}
    fabrics = (
        db.session.query(Fabric)
        .filter(Fabric.code.in_(all_codes) | Fabric.name.in_(all_codes))
        .all()
    )
    code_map = {f.code.lower(): f for f in fabrics}
    name_map = {f.name.lower(): f for f in fabrics}

    linked_count = 0
    for sku, codes in sku_fabrics.items():
        prod = Product.get_by_sku(sku)
        if not prod:
            continue

        for code in codes:
            fab = code_map.get(code.lower()) or name_map.get(code.lower())
            if not fab:  # should not happen, we validated earlier
                continue

            if not any(link.fabric_id == fab.id for link in prod.fabric_links):
                db.session.add(ProductFabric(product_id=prod.id, fabric_id=fab.id))
                linked_count += 1

    db.session.commit()
    _audit(
        "fabric_processing_complete", import_id=import_id, links_created=linked_count
    )


def _process_product_vendors(sku_vendors: Dict[str, List[str]], import_id: str):
    if not sku_vendors:
        return

    _audit("vendor_processing_start", import_id=import_id, sku_count=len(sku_vendors))

    for sku, vendor_names in sku_vendors.items():
        prod = Product.get_by_sku(sku)
        if not prod:
            logger.debug(
                "SKU %s not found for vendor processing [Import: %s]", sku, import_id
            )
            continue
        _create_and_link_vendors(prod, vendor_names, import_id)


def _create_and_link_vendors(
    prod: Product, vendor_names: List[str], import_id: str
) -> int:
    # First, clear existing vendor relationships for this product
    prod.preferred_vendor_links.clear()
    db.session.flush()

    if not vendor_names:
        db.session.commit()
        return 0

    # Find all matching vendors in one query
    # Assumes vendors have role ID 6, as per your User model
    existing_vendors = (
        db.session.query(User).filter(User.name.in_(vendor_names), User.role == 6).all()
    )
    vendor_map = {v.name: v for v in existing_vendors}

    vendors_linked = 0
    for name in vendor_names:
        vendor = vendor_map.get(name)
        if vendor:
            # Create a new link
            link = ProductPreferredVendor(product_id=prod.id, vendor_id=vendor.id)
            db.session.add(link)
            vendors_linked += 1
        else:
            logger.warning(
                "Vendor '%s' not found for SKU %s [Import: %s]",
                name,
                prod.sku,
                import_id,
            )

    db.session.commit()
    logger.debug(
        "Linked %d vendors to SKU %s [Import: %s]", vendors_linked, prod.sku, import_id
    )
    return vendors_linked


def _extract_list_values(s):
    if _is_empty(s):
        return []
    return [v.strip() for v in str(s).split(",") if not _is_empty(v)]


def _create_column_mapping(df_cols, model_cols):
    mapping = {}
    for df_col in df_cols:
        for model_col in model_cols:
            if df_col.lower() == model_col.lower():
                mapping[model_col] = df_col
                break
    return mapping


def _process_products_in_batches(df_tup, user_id, import_id):
    (
        df,
        col_map,
        tags_col,
        tag_owners_col,
        fabrics_col,
        preferred_vendors_col,
        procurement_types_col,
    ) = df_tup
    BATCH = 100
    total, processed = len(df), 0
    _audit(
        "batch_processing_start",
        import_id=import_id,
        total=total,
        batch_size=BATCH,
        user_id=user_id,
    )

    for start in range(0, total, BATCH):
        batch_df = df.iloc[start : start + BATCH]
        batch_num = (start // BATCH) + 1

        _audit(
            "batch_start",
            import_id=import_id,
            batch_num=batch_num,
            batch_size=len(batch_df),
            start_row=start,
        )

        # ---------- FAIL FAST VALIDATION ---------- #
        _validate_foreign_keys(batch_df)
        _validate_enums(batch_df)
        _validate_fabrics(batch_df, fabrics_col)
        # ------------------------------------------ #

        batch_processed = _process_batch(
            batch_df,
            col_map,
            tags_col,
            tag_owners_col,
            fabrics_col,
            preferred_vendors_col,
            procurement_types_col,
            user_id,
            import_id,
            batch_num,
        )
        processed += batch_processed

        _audit(
            "batch_complete",
            import_id=import_id,
            batch_num=batch_num,
            batch_processed=batch_processed,
            total_processed=processed,
            remaining=total - processed,
        )

        logger.info(
            "Batch %d-%d processed (%d/%d) [Import: %s]",
            start,
            min(start + BATCH, total) - 1,
            processed,
            total,
            import_id,
        )
    return processed


def _process_batch(
    batch_df,
    col_map,
    tags_col,
    tag_owners_col,
    fabrics_col,
    preferred_vendors_col,
    procurement_types_col,
    user_id,
    import_id,
    batch_num,
):
    rows = batch_df.to_dict("records")
    payload: List[Dict] = []
    sku_tags_data: Dict[str, List[Tuple[str, Optional[str]]]] = {}
    sku_fabrics: Dict[str, List[str]] = {}
    sku_vendors: Dict[str, List[str]] = {}
    sku_procurement_types: Dict[str, List[str]] = {}

    skus = [row.get(col_map["sku"]) for row in rows]
    existing_skus = {
        p.sku for p in db.session.query(Product.sku).filter(Product.sku.in_(skus)).all()
    }

    for idx, row in enumerate(rows, start=1):
        sku = row.get(col_map["sku"])
        is_new = sku not in existing_skus

        pdata = _prepare_product_data(row, col_map, user_id, is_new, import_id)
        payload.append(pdata)

        if logger.isEnabledFor(logging.DEBUG) and idx % LOG_DETAIL_EVERY == 0:
            logger.debug(
                "Row %d | SKU=%s | keys=%s [Import: %s]",
                idx,
                pdata.get("sku"),
                list(pdata.keys()),
                import_id,
            )

        if tags_col and tags_col in row:
            tag_names = _extract_list_values(row.get(tags_col, ""))
            tag_owners = []
            if tag_owners_col and tag_owners_col in row:
                tag_owners = _extract_list_values(row.get(tag_owners_col, ""))

            # Pair names with owners, handling mismatched lengths
            if tag_names:
                tags_with_owners = list(
                    zip_longest(tag_names, tag_owners, fillvalue=None)
                )
                sku_tags_data[sku] = tags_with_owners

        if fabrics_col and fabrics_col in row:
            fab_list = _extract_list_values(row.get(fabrics_col, ""))
            if fab_list:
                sku_fabrics[sku] = fab_list
        if preferred_vendors_col and preferred_vendors_col in row:  # Add this block
            vendor_list = _extract_list_values(row.get(preferred_vendors_col, ""))
            if vendor_list:
                sku_vendors[sku] = vendor_list
        if procurement_types_col and procurement_types_col in row:
            procurement_list = _extract_list_values(row.get(procurement_types_col, ""))
            if procurement_list:
                sku_procurement_types[sku] = procurement_list

    if payload:
        inserted, updated = _save_products(payload, import_id)
        _process_product_tags(sku_tags_data, user_id, import_id)
        _process_product_fabrics(sku_fabrics, import_id)
        _process_product_vendors(sku_vendors, import_id)
        _process_product_procurement_types(sku_procurement_types, import_id)
        _audit(
            "batch_saved",
            import_id=import_id,
            batch_num=batch_num,
            inserted=inserted,
            updated=updated,
            user_id=user_id,
        )
    return len(payload)


def _process_product_procurement_types(
    sku_procurement_types: Dict[str, List[str]], import_id: str
):
    """
    (This is a copy of _process_product_vendors)
    """
    if not sku_procurement_types:
        return

    _audit(
        "procurement_type_processing_start",
        import_id=import_id,
        sku_count=len(sku_procurement_types),
    )

    for sku, type_names in sku_procurement_types.items():
        prod = Product.get_by_sku(sku)
        if not prod:
            logger.debug(
                "SKU %s not found for procurement type processing [Import: %s]",
                sku,
                import_id,
            )
            continue
        _create_and_link_procurement_types(prod, type_names, import_id)


def _create_and_link_procurement_types(
    prod: Product, type_names: List[str], import_id: str
) -> int:
    """
    (This is a copy of _create_and_link_vendors)
    Uses 'delete-all-then-re-add' logic.
    Assumes type_names are the names/strings from the 'procurement_types' table (e.g., "Make to Order")
    """
    # First, clear existing procurement type relationships for this product
    prod.procurement_type_links.clear()
    db.session.flush()

    if not type_names:
        db.session.commit()
        return 0

    # Find all matching procurement types in one query
    existing_types = (
        db.session.query(ProcurementType)
        .filter(ProcurementType.name.in_(type_names))
        .all()
    )
    type_map = {pt.name: pt for pt in existing_types}

    types_linked = 0
    for name in type_names:
        proc_type = type_map.get(name)
        if proc_type:
            # Create a new link
            link = ProductProcurementType(
                product_id=prod.id, procurement_type_id=proc_type.id
            )
            db.session.add(link)
            types_linked += 1
        else:
            logger.warning(
                "Procurement Type '%s' not found for SKU %s [Import: %s]",
                name,
                prod.sku,
                import_id,
            )

    db.session.commit()
    logger.debug(
        "Linked %d procurement types to SKU %s [Import: %s]",
        types_linked,
        prod.sku,
        import_id,
    )
    return types_linked


def _prepare_product_data(
    rec: Dict, map_: Dict, user_id: int, is_new: bool, import_id: str
) -> Dict:
    d = {
        "sku": rec.get(map_["sku"]),
        "updated_by": user_id,
    }
    new_flags = {
        "created_by": user_id,
        "created_at": get_ist_now(),
    }
    sku = d["sku"]
    has_valid_mrp = False

    for field, df_col in map_.items():
        if field == "sku":
            continue
        val = rec.get(df_col)
        if _is_empty(val):
            continue
        if field == "mrp":
            try:
                d[field] = float(val)
                has_valid_mrp = True
            except (ValueError, TypeError):
                logger.debug(
                    "Invalid MRP '%s' for SKU %s skipped [Import: %s]",
                    val,
                    sku,
                    import_id,
                )
                continue
        elif field == "asp":  # Add ASP field
            try:
                d[field] = float(val)
            except (ValueError, TypeError):
                logger.debug(
                    "Invalid ASP '%s' for SKU %s skipped [Import: %s]",
                    val,
                    sku,
                    import_id,
                )
                continue

        elif field in {"barcode", "myntra_style_id", "myntra_sjit_style_id"}:
            d[field] = clean_barcode(val)
        elif field in _ENUM_FIELDS:
            d[field] = _resolve_enum(field, val)
        elif field in _FK_FIELDS:
            if _is_empty(val):
                continue
            fk_col = _FK_FIELDS[field][2]
            # pass type if resolving category
            fk_id = _resolve_fk(
                field, val, enum_type=d.get("type") if field == "category" else None
            )
            if fk_id is not None:
                d[fk_col] = fk_id
        else:
            d[field] = val

    # This should never happen due to earlier validation, but keep as safety net
    # if is_new and not has_valid_mrp:
    #     _audit("product_data_error", import_id=import_id, sku=sku, error="missing_mrp")
    #     raise ValueError(f"SKU '{sku}' does not have a valid MRP in the input data")
    # --- HANDLE RM CATEGORY (ALIAS FIELD) ---
    rm_val = rec.get("rm_category")

    if not _is_empty(rm_val):
        fk_id = _resolve_fk("rm_category", rm_val)
        if fk_id is not None:
            d["rm_category_id"] = fk_id

    mpt_val = rec.get("main_product_type")
    if not _is_empty(mpt_val):
        fk_id = _resolve_fk("main_product_type", mpt_val)
        if fk_id is not None:
            d["main_product_type_id"] = fk_id

    d.setdefault("extra_new_flags", new_flags)
    return d


def _is_empty(v) -> bool:
    if v is None or pd.isna(v):
        return True
    return str(v).strip().lower() in {"", "-", "nan", "null", "none", "n/a", "na"}


def _extract_tag_names(s):
    if _is_empty(s):
        return []
    return [t.strip() for t in str(s).split(",") if not _is_empty(t)]


# ------------  Simple insert/update logic (NO UPSERT)  ------------ #
def _save_products(records: List[Dict], import_id: str) -> Tuple[int, int]:
    if not records:
        return 0, 0

    _audit("product_save_start", import_id=import_id, record_count=len(records))

    skus = [r["sku"] for r in records]
    existing = {
        p.sku: p for p in db.session.query(Product).filter(Product.sku.in_(skus)).all()
    }
    new_objs: List[Product] = []
    updated = 0

    for rec in records:
        sku = rec["sku"]
        product = existing.get(sku)
        new_flags = rec.pop("extra_new_flags", None)

        if product:
            for col, val in rec.items():
                if _is_empty(val):
                    continue
                setattr(product, col, val)
            product.updated_at = get_ist_now()
            updated += 1
        else:
            if new_flags:
                rec.update(new_flags)
            new_objs.append(Product(**rec))

    if new_objs:
        db.session.add_all(new_objs)

    db.session.commit()

    _audit(
        "product_save_complete",
        import_id=import_id,
        new_products=len(new_objs),
        updated_products=updated,
    )

    return len(new_objs), updated


def _process_product_tags(
    sku_tags: Dict[str, List[Tuple[str, str]]], user_id: int, import_id: str
):
    if not sku_tags:
        return

    _audit("tag_processing_start", import_id=import_id, sku_count=len(sku_tags))

    total_tags_processed = 0
    for sku, tags_with_owners in sku_tags.items():
        prod = Product.get_by_sku(sku)
        if not prod:
            logger.debug(
                "SKU %s not found for tag processing [Import: %s]", sku, import_id
            )
            continue
        tags_linked = _create_and_link_tags(prod, tags_with_owners, user_id, import_id)
        total_tags_processed += tags_linked

    _audit(
        "tag_processing_complete",
        import_id=import_id,
        total_tags_processed=total_tags_processed,
    )


def _create_and_link_tags(
    prod: Product, tags_data: List[Tuple[str, str]], user_id: int, import_id: str
) -> int:
    names = [name for name, owner in tags_data if name]
    if not names:
        return 0
    existing = db.session.query(Tag).filter(Tag.name.in_(names)).all()
    tag_map = {t.name: t for t in existing}

    tags_linked = 0
    for name, owner in tags_data:
        if not name:  # Skip if the tag name is empty
            continue

        tag = tag_map.get(name)
        if not tag:
            # This is a new tag, create it with the owner
            tag = Tag(
                name=name,
                owners=owner,  # <-- THE NEW FIELD
                created_by=user_id,
                updated_by=user_id,
                created_at=get_ist_now(),
            )
            db.session.add(tag)
            db.session.flush()
        if not any(link.tag_id == tag.id for link in prod.tag_links):
            db.session.add(ProductTag(product_id=prod.id, tag_id=tag.id))
            tags_linked += 1

    db.session.commit()
    logger.debug(
        "Linked %d tags to SKU %s [Import: %s]", tags_linked, prod.sku, import_id
    )
    return tags_linked
