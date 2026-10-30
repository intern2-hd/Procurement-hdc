from flask import Blueprint, request
from sqlalchemy.orm import joinedload, load_only
from core import db
from core.models.planner.beauty_planner import (
    PlannerDrop,
    PlannerComponentReceipt,
    PlannerBundleDispatch,
)
from core.models.product.product import Product
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse

planner_bp = Blueprint("planner", __name__)


def _can_edit_planner(user_id, user_role):
    """Return True if the user is allowed to modify planner data."""
    return True


def _renumber_drops():
    """Renumber all drops based on expected_date ascending order."""
    drops = PlannerDrop.query.order_by(
        PlannerDrop.expected_date.asc().nullslast(), PlannerDrop.id.asc()
    ).all()
    for i, drop in enumerate(drops, start=1):
        drop.drop_number = i
    db.session.commit()


def _serialize_drop(d):
    return {
        "id": d.id,
        "drop_number": d.drop_number,
        "vendor_dispatch_date": (
            d.vendor_dispatch_date.isoformat() if d.vendor_dispatch_date else None
        ),
        "expected_date": d.expected_date.isoformat() if d.expected_date else None,
        "dispatch_date": d.dispatch_date.isoformat() if d.dispatch_date else None,
    }


def _get_hero_targets_data():
    """
    Get unique SKUs, overall priority (DIAMOND > HERO > NORMAL), total targeted inventory qty,
    channel-wise targets, and ready-by dates from hero_sku_targets and hero_sku_ready_dates
    for current and future months (using latest revision per month).
    Returns (sorted_products, meta_by_sku).
    Sorted by priority (Diamond > Hero > Normal) then sku ascending.
    """
    from core.models.planner.hero_sku_targets import HeroSKUTarget, HeroSKUReadyDate
    from datetime import datetime, timezone
    from sqlalchemy import func

    current_month = datetime.now(timezone.utc).strftime("%Y-%m")

    # Subquery for latest revision per month for current and future months
    latest_rev_subq = (
        db.session.query(
            HeroSKUTarget.month.label("sub_month"),
            func.max(HeroSKUTarget.revision).label("max_rev"),
        )
        .filter(HeroSKUTarget.month >= current_month)
        .group_by(HeroSKUTarget.month)
        .subquery()
    )

    targets = (
        db.session.query(HeroSKUTarget)
        .join(
            latest_rev_subq,
            (HeroSKUTarget.month == latest_rev_subq.c.sub_month)
            & (HeroSKUTarget.revision == latest_rev_subq.c.max_rev),
        )
        .all()
    )

    ready_dates = (
        db.session.query(HeroSKUReadyDate)
        .join(
            latest_rev_subq,
            (HeroSKUReadyDate.month == latest_rev_subq.c.sub_month)
            & (HeroSKUReadyDate.revision == latest_rev_subq.c.max_rev),
        )
        .all()
    )

    meta_by_sku = {}
    for t in targets:
        s = t.sku.strip() if t.sku else ""
        if not s:
            continue
        if s not in meta_by_sku:
            meta_by_sku[s] = {
                "target_inventory_qty": 0.0,
                "priority": "NORMAL",
                "ready_dates": [],
                "channel_targets": [],
            }
        meta_by_sku[s]["target_inventory_qty"] += float(t.inventory_qty or 0.0)
        p_name = (
            t.priority.name if hasattr(t.priority, "name") else str(t.priority)
        ).upper()
        if "DIAMOND" in p_name:
            meta_by_sku[s]["priority"] = "DIAMOND"
        elif "HERO" in p_name and meta_by_sku[s]["priority"] != "DIAMOND":
            meta_by_sku[s]["priority"] = "HERO"

        if (t.inventory_qty or 0.0) > 0 or (t.sales_qty or 0.0) > 0:
            meta_by_sku[s]["channel_targets"].append(
                {
                    "month": t.month,
                    "channel_name": t.channel_name,
                    "inventory_qty": float(t.inventory_qty or 0.0),
                    "sales_qty": float(t.sales_qty or 0.0),
                    "priority": (
                        "DIAMOND"
                        if "DIAMOND" in p_name
                        else ("HERO" if "HERO" in p_name else "NORMAL")
                    ),
                }
            )

    for rd in ready_dates:
        s = rd.sku.strip() if rd.sku else ""
        if s in meta_by_sku:
            meta_by_sku[s]["ready_dates"].append(
                {
                    "month": rd.month,
                    "channel_name": rd.channel_name,
                    "ready_by_date": (
                        rd.ready_by_date.isoformat() if rd.ready_by_date else None
                    ),
                    "qty": float(rd.qty or 0.0),
                }
            )

    sku_list = list(meta_by_sku.keys())
    if not sku_list:
        return [], {}

    products = Product.query.filter(Product.sku.in_(sku_list)).all()
    priority_rank = {"DIAMOND": 0, "HERO": 1, "NORMAL": 2}
    sorted_products = sorted(
        products,
        key=lambda p: (
            priority_rank.get(
                meta_by_sku.get(p.sku.strip(), {}).get("priority", "NORMAL"), 2
            ),
            p.sku,
        ),
    )

    return sorted_products, meta_by_sku


def _get_hero_target_skus():
    """Returns products sorted by priority from _get_hero_targets_data."""
    prods, _ = _get_hero_targets_data()
    return prods


# ======================== DROPS ========================


@planner_bp.route("/drops", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_drops(user_id, user_role):
    drops = PlannerDrop.query.order_by(PlannerDrop.drop_number.asc()).all()
    return APIResponse.respond({"drops": [_serialize_drop(d) for d in drops]}, 200)


@planner_bp.route("/drops", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def create_drop(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json
    if not data.get("expected_date"):
        return APIResponse.respond({"error": "expected_date is required"}, 400)

    v_date = data.get("vendor_dispatch_date")
    e_date = data["expected_date"]
    if v_date and e_date and str(e_date) < str(v_date):
        return APIResponse.respond(
            {"error": "Expected Receive Date cannot be before Vendor Dispatch Date."},
            400,
        )

    new_drop = PlannerDrop(
        drop_number=0,  # will be set by renumber
        vendor_dispatch_date=data.get("vendor_dispatch_date"),
        expected_date=data["expected_date"],
        dispatch_date=data.get("dispatch_date"),
    )
    db.session.add(new_drop)
    db.session.flush()
    _renumber_drops()

    return APIResponse.respond(_serialize_drop(new_drop), 201)


@planner_bp.route("/drops/<int:drop_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def delete_drop(user_id, user_role, drop_id):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    drop = PlannerDrop.query.get(drop_id)
    if not drop:
        return APIResponse.respond({"error": "Drop not found"}, 404)

    PlannerComponentReceipt.query.filter_by(drop_id=drop_id).delete()
    PlannerBundleDispatch.query.filter_by(drop_id=drop_id).delete()
    db.session.delete(drop)
    db.session.flush()
    _renumber_drops()

    return APIResponse.respond({"message": "Drop deleted"}, 200)


@planner_bp.route("/drops/<int:drop_id>", methods=["PATCH"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def update_drop(user_id, user_role, drop_id):
    """Update a drop's expected_date and/or dispatch_date. Renumbers after date change."""
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    from datetime import date as date_type

    data = request.json
    drop = PlannerDrop.query.get(drop_id)
    if not drop:
        return APIResponse.respond({"error": "Drop not found"}, 404)

    if "expected_date" in data:
        drop.expected_date = data["expected_date"]
    if "vendor_dispatch_date" in data:
        drop.vendor_dispatch_date = data["vendor_dispatch_date"]
    if "dispatch_date" in data:
        drop.dispatch_date = data["dispatch_date"]

    # Validate dates
    v_date = drop.vendor_dispatch_date
    e_date = drop.expected_date
    if v_date and e_date and str(e_date) < str(v_date):
        return APIResponse.respond(
            {"error": "Expected Receive Date cannot be before Vendor Dispatch Date."},
            400,
        )

    # Check for merges if expected and vendor_dispatch dates match another drop
    if drop.expected_date or drop.vendor_dispatch_date:
        matching_drop = PlannerDrop.query.filter(
            PlannerDrop.id != drop.id,
            PlannerDrop.expected_date == drop.expected_date,
            PlannerDrop.vendor_dispatch_date == drop.vendor_dispatch_date,
        ).first()

        if matching_drop:
            # Merge current drop into matching_drop
            for r in PlannerComponentReceipt.query.filter_by(drop_id=drop.id).all():
                existing = PlannerComponentReceipt.query.filter_by(
                    component_id=r.component_id, drop_id=matching_drop.id
                ).first()
                if existing:
                    existing.quantity = r.quantity
                    db.session.delete(r)
                else:
                    r.drop_id = matching_drop.id

            for d in PlannerBundleDispatch.query.filter_by(drop_id=drop.id).all():
                existing = PlannerBundleDispatch.query.filter_by(
                    bundle_sku_id=d.bundle_sku_id, drop_id=matching_drop.id
                ).first()
                if existing:
                    existing.dispatch_qty = d.dispatch_qty
                    db.session.delete(d)
                else:
                    d.drop_id = matching_drop.id

            db.session.delete(drop)
            db.session.flush()
            _renumber_drops()
            return APIResponse.respond(_serialize_drop(matching_drop), 200)

    # Validate: dispatch_date must not be before expected_date
    if drop.expected_date and drop.dispatch_date:
        exp = (
            drop.expected_date
            if isinstance(drop.expected_date, date_type)
            else date_type.fromisoformat(str(drop.expected_date))
        )
        disp = (
            drop.dispatch_date
            if isinstance(drop.dispatch_date, date_type)
            else date_type.fromisoformat(str(drop.dispatch_date))
        )
        if disp < exp:
            db.session.rollback()
            return APIResponse.respond(
                {"error": "Dispatch date cannot be before the receive date"}, 400
            )

    db.session.flush()
    _renumber_drops()

    return APIResponse.respond(_serialize_drop(drop), 200)


@planner_bp.route("/export-template", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def export_template(user_id, user_role):
    import csv, io
    from flask import Response

    # 1. Get all active components from hero target SKUs
    products = _get_hero_target_skus()
    bundle_ids = [p.id for p in products]

    # We need to find all components for these bundles.
    # Since we can't easily fetch BOMs cleanly here without duplicating logic,
    # let's just get the components from the current PlannerComponentReceipts + BOMs.
    # Actually, getting BOMs is best. Let's do a quick query.
    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial

    component_ids = set()
    for b_id in bundle_ids:
        p = Product.query.get(b_id)
        if not p:
            continue
        if not p.is_bundle:
            component_ids.add(b_id)
            continue

        for pbom in ProductBOM.query.filter_by(parent_id=b_id).all():
            component_ids.add(pbom.component_id)
        for bm in BOMMaterial.query.filter_by(parent_id=b_id).all():
            component_ids.add(bm.component_id)
        for pb in ProductBombing.query.filter_by(product_id=b_id).all():
            p_comp = Product.query.filter_by(sku=pb.sku).first()
            if p_comp:
                component_ids.add(p_comp.id)

    components = (
        Product.query.filter(Product.id.in_(list(component_ids))).all()
        if component_ids
        else []
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Component SKU",
            "Component Name",
            "Vendor Dispatch Date (YYYY-MM-DD)",
            "Expected Receive Date (YYYY-MM-DD)",
            "Quantity",
        ]
    )

    for comp in components:
        # Prepopulate with existing receipts if any
        receipts = PlannerComponentReceipt.query.filter_by(component_id=comp.id).all()
        if receipts:
            for r in receipts:
                drop = PlannerDrop.query.get(r.drop_id)
                writer.writerow(
                    [
                        comp.sku,
                        comp.name,
                        (
                            drop.vendor_dispatch_date.isoformat()
                            if drop and drop.vendor_dispatch_date
                            else ""
                        ),
                        (
                            drop.expected_date.isoformat()
                            if drop and drop.expected_date
                            else ""
                        ),
                        r.quantity,
                    ]
                )
        else:
            # Empty row for them to fill
            writer.writerow([comp.sku, comp.name, "", "", 0])

    output.seek(0)
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={
            "Content-Disposition": "attachment;filename=planner_receipts_template.csv"
        },
    )


@planner_bp.route("/upload-template", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def upload_template(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)

    import pandas as pd
    from psycopg2.extras import execute_values
    from sqlalchemy import text

    if "file" not in request.files:
        return APIResponse.respond({"error": "No file uploaded"}, 400)

    file = request.files["file"]

    try:
        df = pd.read_csv(file)
    except Exception as e:
        return APIResponse.respond({"error": f"Failed to parse CSV: {str(e)}"}, 400)

    # Map headers to standard names based on matching keywords
    col_mapping = {}
    for col in df.columns:
        c = str(col).lower()
        if "sku" in c:
            col_mapping[col] = "sku"
        elif "expected" in c or "receive" in c:
            col_mapping[col] = "e_date"
        elif "vendor" in c or "dispatch" in c:
            col_mapping[col] = "v_date"
        elif "qty" in c or "quantity" in c:
            col_mapping[col] = "qty"

    df = df.rename(columns=col_mapping)

    if "sku" not in df.columns or "e_date" not in df.columns or "qty" not in df.columns:
        return APIResponse.respond(
            {"error": "CSV must contain SKU, Expected Date, and Quantity columns."}, 400
        )

    if "v_date" not in df.columns:
        df["v_date"] = None

    # Drop rows with no SKU or no expected date
    df = df.dropna(subset=["sku", "e_date"])
    df["sku"] = df["sku"].astype(str).str.strip()
    df = df[df["sku"] != ""]

    if df.empty:
        return APIResponse.respond({"error": "No valid rows found in CSV"}, 400)

    # Standardize dates
    df["v_date"] = pd.to_datetime(df["v_date"], errors="coerce").dt.date
    df["e_date"] = pd.to_datetime(df["e_date"], errors="coerce").dt.date

    # Check for invalid expected dates
    if df["e_date"].isna().any():
        return APIResponse.respond(
            {
                "error": "Some rows have invalid or missing Expected Receive Date (YYYY-MM-DD)"
            },
            400,
        )

    invalid_dates = df[pd.notna(df["v_date"]) & (df["e_date"] < df["v_date"])]
    if not invalid_dates.empty:
        return APIResponse.respond(
            {"error": "Expected Receive Date cannot be before Vendor Dispatch Date."},
            400,
        )

    # Convert qty to int
    df["qty"] = pd.to_numeric(df["qty"], errors="coerce").fillna(0).astype(int)

    if (df["qty"] <= 0).any():
        return APIResponse.respond(
            {"error": "Rows with expected dates must have a quantity greater than 0."},
            400,
        )

    # Get allowed components
    products = _get_hero_target_skus()
    bundle_ids = [p.id for p in products]

    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial

    component_ids = set()
    for b_id in bundle_ids:
        p = Product.query.get(b_id)
        if not p:
            continue
        if not p.is_bundle:
            component_ids.add(b_id)
            continue

        for pbom in ProductBOM.query.filter_by(parent_id=b_id).all():
            component_ids.add(pbom.component_id)
        for bm in BOMMaterial.query.filter_by(parent_id=b_id).all():
            component_ids.add(bm.component_id)
        for pb in ProductBombing.query.filter_by(product_id=b_id).all():
            p_comp = Product.query.filter_by(sku=pb.sku).first()
            if p_comp:
                component_ids.add(p_comp.id)

    valid_products = (
        Product.query.filter(Product.id.in_(list(component_ids))).all()
        if component_ids
        else []
    )
    allowed_skus = {p.sku: p.id for p in valid_products}

    # Validate all SKUs in dataframe
    invalid_skus = set(df["sku"]) - set(allowed_skus.keys())
    if invalid_skus:
        return APIResponse.respond(
            {
                "error": f"Upload rejected. The following SKUs are not part of currently planned bundles: {', '.join(invalid_skus)}"
            },
            400,
        )

    # Map product_id
    df["component_id"] = df["sku"].map(allowed_skus)

    # Keep last duplicate (Vendor Date + Expected Date + Component)
    df["v_date_str"] = df["v_date"].astype(str).replace("NaT", "")
    df["e_date_str"] = df["e_date"].astype(str)
    df = df.drop_duplicates(
        subset=["component_id", "v_date_str", "e_date_str"], keep="last"
    )

    # 1. Fetch/Create Planner Drops
    unique_drops = df[["v_date", "e_date"]].drop_duplicates()

    # Find existing drops
    existing_drops = PlannerDrop.query.all()
    drop_map = {}  # (v_date, e_date) -> drop_id
    for d in existing_drops:
        drop_map[(d.vendor_dispatch_date, d.expected_date)] = d.id

    new_drops = []
    for _, row in unique_drops.iterrows():
        v = row["v_date"] if pd.notna(row["v_date"]) else None
        e = row["e_date"]
        if (v, e) not in drop_map:
            drop = PlannerDrop(drop_number=0, vendor_dispatch_date=v, expected_date=e)
            db.session.add(drop)
            new_drops.append((v, e, drop))

    if new_drops:
        db.session.flush()  # get IDs for new drops
        for v, e, drop in new_drops:
            drop_map[(v, e)] = drop.id

    # 2. Upsert receipts safely using standard SQLAlchemy (no unique constraints needed)
    df["drop_id"] = df.apply(
        lambda r: drop_map[
            (r["v_date"] if pd.notna(r["v_date"]) else None, r["e_date"])
        ],
        axis=1,
    )

    drop_ids = df["drop_id"].unique().tolist()
    existing_receipts = PlannerComponentReceipt.query.filter(
        PlannerComponentReceipt.drop_id.in_(drop_ids)
    ).all()
    receipt_map = {(r.component_id, r.drop_id): r for r in existing_receipts}

    for _, row in df.iterrows():
        comp_id = row["component_id"]
        d_id = row["drop_id"]
        qty = row["qty"]

        if (comp_id, d_id) in receipt_map:
            receipt_map[(comp_id, d_id)].quantity = qty
        else:
            new_r = PlannerComponentReceipt(
                component_id=comp_id, drop_id=d_id, quantity=qty
            )
            db.session.add(new_r)
            receipt_map[(comp_id, d_id)] = new_r

    db.session.commit()
    _renumber_drops()
    return APIResponse.respond({"message": "Template uploaded successfully"}, 200)


# ======================== SKUs ========================


@planner_bp.route("/skus", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_skus(user_id, user_role):
    products, meta_map = _get_hero_targets_data()
    return APIResponse.respond(
        [
            {
                "id": p.id,
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "is_bundle": bool(p.is_bundle),
                "priority": meta_map.get((p.sku or "").strip(), {}).get(
                    "priority", "NORMAL"
                ),
                "target_inventory_qty": meta_map.get((p.sku or "").strip(), {}).get(
                    "target_inventory_qty", 0.0
                ),
                "ready_dates": meta_map.get((p.sku or "").strip(), {}).get(
                    "ready_dates", []
                ),
                "channel_targets": meta_map.get((p.sku or "").strip(), {}).get(
                    "channel_targets", []
                ),
            }
            for p in products
        ],
        200,
    )


@planner_bp.route("/skus/details", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_sku_details(user_id, user_role):
    """
    Lightning-fast endpoint returning BOM components and stock
    ONLY for the hero target SKUs, avoiding full catalog scans.
    """
    products = _get_hero_target_skus()
    if not products:
        return APIResponse.respond([], 200)

    product_ids = [p.id for p in products]

    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial
    from core.apis.dashboard.inventory import get_direct_components, safe_image_url

    product_by_id = {p.id: p for p in products}

    new_bom_map = {}
    for bm in BOMMaterial.query.filter(BOMMaterial.parent_id.in_(product_ids)).all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.filter(ProductBOM.parent_id.in_(product_ids)).all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.filter(
        ProductBombing.product_id.in_(product_ids)
    ).all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    component_ids = set()
    old_bom_skus = set()
    for p_id in product_ids:
        for bm in new_bom_map.get(p_id, []):
            component_ids.add(bm.component_id)
        for pbom in product_bom_map.get(p_id, []):
            component_ids.add(pbom.component_id)
        for pb in old_bom_map.get(p_id, []):
            old_bom_skus.add(pb.sku)

    if component_ids or old_bom_skus:
        filters = []
        if component_ids:
            filters.append(Product.id.in_(list(component_ids)))
        if old_bom_skus:
            filters.append(Product.sku.in_(list(old_bom_skus)))
        comp_products = Product.query.filter(db.or_(*filters)).all()
        for cp in comp_products:
            product_by_id[cp.id] = cp

    product_by_sku = {p.sku: p for p in product_by_id.values()}

    result = []
    for p in products:
        if not p.is_bundle:
            result.append(
                {
                    "id": p.id,
                    "sku": p.sku,
                    "name": p.name,
                    "image_url": safe_image_url(p.image_url),
                    "available_qty": p.available_stock or 0,
                    "calculated_available_qty": p.available_stock or 0,
                    "bom_components": [
                        {
                            "component_sku": p.sku,
                            "component_name": p.name,
                            "required_qty": 1,
                            "available_qty": p.available_stock or 0,
                            "image_url": safe_image_url(p.image_url),
                        }
                    ],
                    "is_bundle": False,
                }
            )
            continue

        direct = get_direct_components(
            p.id,
            product_by_id,
            product_by_sku,
            new_bom_map,
            product_bom_map,
            old_bom_map,
        )

        bom_components = []
        calc_qty = 99999999
        for comp in direct:
            cp = product_by_id.get(comp["component_id"])
            if cp:
                avail = cp.available_stock or 0
                req = comp["qty_per_unit"]
                bom_components.append(
                    {
                        "component_sku": cp.sku,
                        "component_name": cp.name,
                        "required_qty": req,
                        "available_qty": avail,
                        "image_url": safe_image_url(cp.image_url),
                    }
                )
                if req > 0:
                    limiting = int(avail // req)
                    if limiting < calc_qty:
                        calc_qty = limiting

        if calc_qty == 99999999:
            calc_qty = 0

        result.append(
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name,
                "image_url": safe_image_url(p.image_url),
                "available_qty": p.available_stock or 0,
                "calculated_available_qty": calc_qty,
                "bom_components": bom_components,
                "is_bundle": True,
            }
        )

    return APIResponse.respond(result, 200)


@planner_bp.route("/skus", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def add_planner_sku(user_id, user_role):
    return APIResponse.respond(
        {"message": "SKUs are managed dynamically from Hero SKU Targets planner."}, 400
    )


@planner_bp.route("/skus/<int:sku_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def remove_planner_sku(user_id, user_role, sku_id):
    return APIResponse.respond(
        {"message": "SKUs are managed dynamically from Hero SKU Targets planner."}, 400
    )


# ======================== DATA ========================


@planner_bp.route("/data", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_data(user_id, user_role):
    receipts = (
        db.session.query(
            PlannerComponentReceipt.id,
            PlannerComponentReceipt.drop_id,
            PlannerComponentReceipt.quantity,
            Product.sku.label("component_sku"),
        )
        .join(Product, Product.id == PlannerComponentReceipt.component_id)
        .all()
    )

    dispatches = PlannerBundleDispatch.query.all()

    return APIResponse.respond(
        {
            "receipts": [
                {
                    "component_sku": r.component_sku,
                    "drop_id": r.drop_id,
                    "quantity": r.quantity,
                }
                for r in receipts
            ],
            "dispatches": [
                {
                    "bundle_sku_id": d.bundle_sku_id,
                    "drop_id": d.drop_id,
                    "dispatch_qty": d.dispatch_qty,
                }
                for d in dispatches
            ],
        },
        200,
    )


@planner_bp.route("/update", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def update_planner_data(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json

    if data["type"] == "receipt":
        qty = int(data.get("quantity", 0))
        component = Product.query.filter_by(sku=data["component_sku"]).first()
        if not component:
            return APIResponse.respond(
                {"error": f"Component '{data['component_sku']}' not found"}, 404
            )
        receipt = PlannerComponentReceipt.query.filter_by(
            component_id=component.id, drop_id=data["drop_id"]
        ).first()
        if qty <= 0:
            if receipt:
                db.session.delete(receipt)
        else:
            if not receipt:
                receipt = PlannerComponentReceipt(
                    component_id=component.id, drop_id=data["drop_id"]
                )
                db.session.add(receipt)
            receipt.quantity = qty

    elif data["type"] == "dispatch":
        qty = int(data.get("quantity", 0))
        dispatch = PlannerBundleDispatch.query.filter_by(
            bundle_sku_id=data["bundle_sku_id"], drop_id=data["drop_id"]
        ).first()
        if qty <= 0:
            if dispatch:
                db.session.delete(dispatch)
        else:
            if not dispatch:
                dispatch = PlannerBundleDispatch(
                    bundle_sku_id=data["bundle_sku_id"], drop_id=data["drop_id"]
                )
                db.session.add(dispatch)
            dispatch.dispatch_qty = qty

    db.session.commit()
    return APIResponse.respond({"status": "success"}, 200)


@planner_bp.route("/bulk-save", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def bulk_save_planner_data(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json or {}
    receipts_data = data.get("receipts", [])
    dispatches_data = data.get("dispatches", [])

    # Optimize receipts updates with batch prefetching
    if receipts_data:
        comp_skus = list(
            {r.get("component_sku") for r in receipts_data if r.get("component_sku")}
        )
        drop_ids = list({r.get("drop_id") for r in receipts_data if r.get("drop_id")})
        products_map = (
            {p.sku: p for p in Product.query.filter(Product.sku.in_(comp_skus)).all()}
            if comp_skus
            else {}
        )

        comp_ids = [p.id for p in products_map.values()]
        existing_receipts = (
            {
                (rec.component_id, rec.drop_id): rec
                for rec in PlannerComponentReceipt.query.filter(
                    PlannerComponentReceipt.component_id.in_(comp_ids),
                    PlannerComponentReceipt.drop_id.in_(drop_ids),
                ).all()
            }
            if comp_ids and drop_ids
            else {}
        )

        for r in receipts_data:
            comp_sku = r.get("component_sku")
            drop_id = r.get("drop_id")
            qty = int(r.get("quantity", 0))
            if not comp_sku or not drop_id:
                continue
            component = products_map.get(comp_sku)
            if not component:
                continue
            receipt = existing_receipts.get((component.id, drop_id))
            if qty <= 0:
                if receipt:
                    db.session.delete(receipt)
                    existing_receipts.pop((component.id, drop_id), None)
            else:
                if not receipt:
                    receipt = PlannerComponentReceipt(
                        component_id=component.id, drop_id=drop_id
                    )
                    db.session.add(receipt)
                    existing_receipts[(component.id, drop_id)] = receipt
                receipt.quantity = qty

    # Optimize dispatches updates with batch prefetching
    if dispatches_data:
        bundle_ids = list(
            {d.get("bundle_sku_id") for d in dispatches_data if d.get("bundle_sku_id")}
        )
        disp_drop_ids = list(
            {d.get("drop_id") for d in dispatches_data if d.get("drop_id")}
        )
        existing_dispatches = (
            {
                (disp.bundle_sku_id, disp.drop_id): disp
                for disp in PlannerBundleDispatch.query.filter(
                    PlannerBundleDispatch.bundle_sku_id.in_(bundle_ids),
                    PlannerBundleDispatch.drop_id.in_(disp_drop_ids),
                ).all()
            }
            if bundle_ids and disp_drop_ids
            else {}
        )

        for d in dispatches_data:
            bundle_id = d.get("bundle_sku_id")
            drop_id = d.get("drop_id")
            qty = int(d.get("quantity", 0))
            if not bundle_id or not drop_id:
                continue
            dispatch = existing_dispatches.get((bundle_id, drop_id))
            if qty <= 0:
                if dispatch:
                    db.session.delete(dispatch)
                    existing_dispatches.pop((bundle_id, drop_id), None)
            else:
                if not dispatch:
                    dispatch = PlannerBundleDispatch(
                        bundle_sku_id=bundle_id, drop_id=drop_id
                    )
                    db.session.add(dispatch)
                    existing_dispatches[(bundle_id, drop_id)] = dispatch
                dispatch.dispatch_qty = qty

    db.session.commit()
    return APIResponse.respond({"status": "success"}, 200)
