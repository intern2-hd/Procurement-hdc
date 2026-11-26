from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request, g, has_request_context
from core import db, cache
from core.models.planner.hero_sku_targets import (
    HeroSKUTarget,
    HeroMonthLock,
    HERO_CHANNELS,
    HeroSKUReadyDate,
    HeroSKUTargetChangeLog,
)
from core.models.product.product import Product, TypeEnum, ProductStatusEnum
from core.models.sales.sales_data import ProductMTDSales
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse
from sqlalchemy import delete as sa_delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
import pandas as pd
import math
import re
import io
from datetime import datetime, timedelta, date
import pytz
from collections import namedtuple

LightProduct = namedtuple(
    "LightProduct",
    [
        "id",
        "sku",
        "name",
        "image_url",
        "moq",
        "available_stock",
        "unit_of_measure",
        "is_bundle",
        "type",
        "vendor_lead_time",
    ],
)


def _current_month():
    """Return the current month as 'YYYY-MM' in IST."""
    return datetime.now(pytz.timezone("Asia/Kolkata")).strftime("%Y-%m")


def _get_latest_revision_for_month(month: str) -> int:
    """Return the highest created revision for a month in HeroSKUTarget, defaulting to 0."""
    from sqlalchemy import func

    max_rev = (
        db.session.query(func.max(HeroSKUTarget.revision))
        .filter(HeroSKUTarget.month == month)
        .scalar()
    )
    return max_rev if max_rev is not None else 0


def _get_latest_locked_revision_for_month(month: str):
    """Return the highest LOCKED revision for a month from HeroMonthLock, or None if unlocked."""
    from sqlalchemy import func
    from core.models.planner.hero_sku_targets import HeroMonthLock

    return (
        db.session.query(func.max(HeroMonthLock.revision))
        .filter(HeroMonthLock.month == month)
        .scalar()
    )


def _latest_rev_subquery():
    """Return a subquery of (month, max(revision)) for filtering HeroSKUTarget
    queries to the LATEST revision that exists for each month.

    Lock state is deliberately ignored. HeroMonthLock now only drives view
    behaviour (which revision the UI opens on), so every data consumer must
    resolve against the newest revision whether or not it has been locked.

    This is the bulk equivalent of _get_latest_revision_for_month() and must
    stay in step with it.
    """
    from sqlalchemy import func

    return (
        db.session.query(
            HeroSKUTarget.month.label("sub_month"),
            func.max(HeroSKUTarget.revision).label("max_rev"),
        )
        .group_by(HeroSKUTarget.month)
        .subquery()
    )


def _is_month_locked(month: str, revision: int = None) -> bool:
    """Return True if the given month (and revision, if specified) has been manually locked in HeroMonthLock."""
    if revision is None:
        locked_rev = _get_latest_locked_revision_for_month(month)
        return locked_rev is not None
    return db.session.get(HeroMonthLock, (month, revision)) is not None


def _get_product_by_id(prod_id: int):
    if has_request_context():
        if not hasattr(g, "product_cache_by_id"):
            g.product_cache_by_id = {}
        if prod_id in g.product_cache_by_id:
            return g.product_cache_by_id[prod_id]

    row = (
        db.session.query(
            Product.id,
            Product.sku,
            Product.name,
            Product.image_url,
            Product.moq,
            Product.available_stock,
            Product.unit_of_measure,
            Product.is_bundle,
            Product.type,
            Product.vendor_lead_time,
        )
        .filter(Product.id == prod_id)
        .first()
    )

    if not row:
        return None

    prod = LightProduct(*row)
    if has_request_context():
        g.product_cache_by_id[prod.id] = prod
        if not hasattr(g, "product_cache_by_sku"):
            g.product_cache_by_sku = {}
        g.product_cache_by_sku[prod.sku] = prod
    return prod


def _get_product_by_sku(sku: str):
    if has_request_context():
        if not hasattr(g, "product_cache_by_sku"):
            g.product_cache_by_sku = {}
        if sku in g.product_cache_by_sku:
            return g.product_cache_by_sku[sku]

    row = (
        db.session.query(
            Product.id,
            Product.sku,
            Product.name,
            Product.image_url,
            Product.moq,
            Product.available_stock,
            Product.unit_of_measure,
            Product.is_bundle,
            Product.type,
            Product.vendor_lead_time,
        )
        .filter(Product.sku == sku)
        .first()
    )

    if not row:
        return None

    prod = LightProduct(*row)
    if has_request_context():
        g.product_cache_by_sku[sku] = prod
        if not hasattr(g, "product_cache_by_id"):
            g.product_cache_by_id = {}
        g.product_cache_by_id[prod.id] = prod
    return prod


def _prefetch_all_products_and_bom(extra_skus=None):
    """Bulk-load ALL products that can participate in Hero planning AND all BOM relationships into g caches.
    Runs raw tuple queries without heavy SQLAlchemy ORM hydration, loading all BOM rows and all needed products
    in single unified batch queries. Eliminates N+1 queries completely and reduces memory footprint by ~90%.
    """
    if not has_request_context():
        return
    if getattr(g, "_products_and_bom_prefetched", False):
        if extra_skus:
            missing_skus = [
                s
                for s in extra_skus
                if s and s not in getattr(g, "product_cache_by_sku", {})
            ]
            if missing_skus:
                from core.models.product.product import Product

                query = db.session.query(
                    Product.id,
                    Product.sku,
                    Product.name,
                    Product.image_url,
                    Product.moq,
                    Product.available_stock,
                    Product.unit_of_measure,
                    Product.is_bundle,
                    Product.type,
                    Product.vendor_lead_time,
                ).filter(Product.sku.in_(missing_skus))
                for row in query.all():
                    p = LightProduct(*row)
                    g.product_cache_by_id[p.id] = p
                    g.product_cache_by_sku[p.sku] = p
        return

    if not hasattr(g, "product_cache_by_id"):
        g.product_cache_by_id = {}
    if not hasattr(g, "product_cache_by_sku"):
        g.product_cache_by_sku = {}
    if not hasattr(g, "direct_comps_cache"):
        g.direct_comps_cache = {}

    from sqlalchemy import or_
    from core.models.product.product import Product
    from core.models.product.BOMMaterial import BOMMaterial
    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.planner.hero_sku_targets import HeroSKUTarget

    # Step 1: Query raw BOM tuples (no ORM object hydration)
    bm_rows = db.session.query(
        BOMMaterial.parent_id,
        BOMMaterial.component_id,
        BOMMaterial.qty_per_unit,
        BOMMaterial.level,
    ).all()
    pbom_rows = db.session.query(
        ProductBOM.parent_id,
        ProductBOM.component_id,
        ProductBOM.qty_per_unit,
        ProductBOM.level,
    ).all()
    pb_rows = db.session.query(
        ProductBombing.product_id,
        ProductBombing.sku,
        ProductBombing.quantity,
    ).all()

    # Step 2: Collect all needed IDs and SKUs
    needed_ids = set()
    needed_skus = set()
    if extra_skus:
        needed_skus.update([s for s in extra_skus if s])

    # Add all current & future HeroSKUTarget SKUs so no target SKU ever misses cache
    try:
        curr_m = _current_month()
        target_skus = [
            r[0]
            for r in db.session.query(HeroSKUTarget.sku)
            .filter(HeroSKUTarget.month >= curr_m)
            .distinct()
            .all()
            if r[0]
        ]
        needed_skus.update(target_skus)
    except Exception:
        pass

    bom_by_parent = {}
    for p_id, c_id, qty, lvl in bm_rows:
        if p_id is not None:
            needed_ids.add(p_id)
        if c_id is not None:
            needed_ids.add(c_id)
            bom_by_parent.setdefault(p_id, []).append(
                {"component_id": c_id, "qty_per_unit": qty, "level": lvl or 1}
            )

    pbom_by_parent = {}
    for p_id, c_id, qty, lvl in pbom_rows:
        if p_id is not None:
            needed_ids.add(p_id)
        if c_id is not None:
            needed_ids.add(c_id)
            pbom_by_parent.setdefault(p_id, []).append(
                {"component_id": c_id, "qty_per_unit": qty, "level": lvl or 1}
            )

    for p_id, comp_sku, _ in pb_rows:
        if p_id is not None:
            needed_ids.add(p_id)
        if comp_sku:
            needed_skus.add(comp_sku)

    needed_ids.discard(None)
    needed_skus.discard(None)

    # Step 3: Fetch all needed products in a single batch query (10 lightweight columns)
    conds = []
    if needed_ids:
        conds.append(Product.id.in_(needed_ids))
    if needed_skus:
        conds.append(Product.sku.in_(needed_skus))

    if conds:
        product_rows = (
            db.session.query(
                Product.id,
                Product.sku,
                Product.name,
                Product.image_url,
                Product.moq,
                Product.available_stock,
                Product.unit_of_measure,
                Product.is_bundle,
                Product.type,
                Product.vendor_lead_time,
            )
            .filter(or_(*conds))
            .all()
        )
        for row in product_rows:
            p = LightProduct(*row)
            g.product_cache_by_id[p.id] = p
            g.product_cache_by_sku[p.sku] = p

    # Step 4: Build ProductBombing structure using prefetched products
    bombing_by_parent = {}
    for p_id, comp_sku, qty in pb_rows:
        comp_prod = g.product_cache_by_sku.get(comp_sku)
        if comp_prod:
            bombing_by_parent.setdefault(p_id, []).append(
                {"component_id": comp_prod.id, "qty_per_unit": qty, "level": 1}
            )

    # Step 5: Build direct_comps_cache with priority: BOMMaterial > ProductBOM > ProductBombing
    all_parent_ids = (
        set(bom_by_parent.keys())
        | set(pbom_by_parent.keys())
        | set(bombing_by_parent.keys())
    )
    for pid in all_parent_ids:
        parent_prod = g.product_cache_by_id.get(pid)
        parent_sku = parent_prod.sku if parent_prod else ""
        comps = []
        if pid in bom_by_parent:
            comps = bom_by_parent[pid]
        elif pid in pbom_by_parent:
            comps = pbom_by_parent[pid]
        elif pid in bombing_by_parent:
            comps = bombing_by_parent[pid]

        g.direct_comps_cache[(pid, parent_sku)] = comps
        g.direct_comps_cache[(pid, "")] = comps
        g.direct_comps_cache[pid] = comps

    g._products_prefetched = True
    g._bom_prefetched = True
    g._products_and_bom_prefetched = True


def _prefetch_all_products(extra_skus=None):
    """Bulk-load products into cache via unified loader."""
    _prefetch_all_products_and_bom(extra_skus=extra_skus)


def _prefetch_all_bom_data():
    """Bulk-load BOM relationships into cache via unified loader."""
    _prefetch_all_products_and_bom()


hero_planner_bp = Blueprint("hero_planner", __name__)

ALLOWED_ROLES = [1, 2, 3, 5, 7, 10]


# ── Helpers (batch upsert) ───────────────────────────────────────────────────


def _bulk_upsert_hero(payload):
    """
    Batch upsert into hero_sku_targets using PostgreSQL ON CONFLICT DO UPDATE.
    payload: list of dicts with keys: sku, channel_name, month, revision, sales_qty, inventory_qty
    """
    if not payload:
        return
    for i in range(0, len(payload), 200):
        batch = payload[i : i + 200]
        for item in batch:
            if "revision" not in item or item["revision"] is None:
                item["revision"] = 0
        stmt = pg_insert(HeroSKUTarget).values(batch)
        stmt = stmt.on_conflict_do_update(
            constraint="unique_hero_sku_channel_month_revision",
            set_={
                "sales_qty": stmt.excluded.sales_qty,
                "inventory_qty": stmt.excluded.inventory_qty,
                "asp": stmt.excluded.asp,
                "priority": stmt.excluded.priority,
            },
        )
        db.session.execute(stmt)


def _floor_int_qty(val):
    """
    Parse a quantity value, always taking the floor integer value as float.
    E.g. 4.6 -> 4.0, 10.9 -> 10.0, 0.9 -> 0.0, '5.8' -> 5.0
    """
    if val is None or str(val).strip().lower() in ["nan", "none", "null", ""]:
        return 0.0
    try:
        f_val = float(str(val).strip())
        return float(math.floor(f_val))
    except (ValueError, TypeError):
        return 0.0


def _format_date_dd_mm_yyyy(d):
    """
    Format any date, datetime, or string strictly into DD-MM-YYYY without time.
    E.g. date(2026, 11, 20) -> "20-11-2026", "2026-11-20 00:00:00" -> "20-11-2026".
    """
    if not d:
        return ""
    from datetime import datetime, date

    if isinstance(d, (datetime, date)):
        return d.strftime("%d-%m-%Y")
    s = str(d).strip()
    if " " in s:
        s = s.split()[0].strip()
    if "T" in s:
        s = s.split("T")[0].strip()
    if ":" in s:
        s = s.replace(":", "-")
    m_iso = re.match(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$", s)
    if m_iso:
        yyyy, mm, dd = m_iso.groups()
        return f"{int(dd):02d}-{int(mm):02d}-{yyyy}"
    m_dmy = re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$", s)
    if m_dmy:
        dd, mm, yyyy = m_dmy.groups()
        return f"{int(dd):02d}-{int(mm):02d}-{yyyy}"
    return s


def _parse_all_ready_dates(val):
    """
    Parse a string or date object into a list of datetime.date objects.
    Enforces Indian date format standard DD-MM-YYYY (e.g. 02-03-2026 is 2nd March 2026).
    Supports multiple comma-separated split dates (e.g. "15-03-2026, 30-03-2026").
    Robustly handles time components like "20-11-2026 00:00:00", "20:11:2026 00:00:00", and colon separators.
    """
    if not val or str(val).strip().lower() in ["nan", "none", "null", ""]:
        return []
    from datetime import datetime, date

    if isinstance(val, datetime):
        return [val.date()]
    if isinstance(val, date):
        return [val]

    val_str = str(val).strip()
    tokens = [t.strip() for t in val_str.split(",") if t.strip()]
    parsed_dates = []

    # Strict Indian format priority: DD-MM-YYYY / DD-MM-YY, DD/MM/YYYY / DD/MM/YY, ISO YYYY-MM-DD
    date_formats = [
        "%d-%m-%Y",
        "%d-%m-%y",
        "%d/%m/%Y",
        "%d/%m/%y",
        "%Y-%m-%d",
        "%Y/%m/%d",
    ]

    for token in tokens:
        t_clean = token.strip()
        # Discard time component if present, e.g. "20-11-2026 00:00:00" -> "20-11-2026"
        if " " in t_clean:
            t_clean = t_clean.split()[0].strip()
        if "T" in t_clean:
            t_clean = t_clean.split("T")[0].strip()

        # Handle colon-separated date parts like "20:11:2026" or "2026:11:20"
        if ":" in t_clean:
            t_clean = t_clean.replace(":", "-")

        d_obj = None
        for fmt in date_formats:
            try:
                d_obj = datetime.strptime(t_clean, fmt).date()
                break
            except ValueError:
                continue

        if d_obj:
            parsed_dates.append(d_obj)

    return parsed_dates


def _parse_ready_date_str(val):
    """
    Parse a date string or object into a datetime.date object.
    Supports formats like DD-MM-YYYY, DD-MM-YY, DD/MM/YYYY, DD/MM/YY, YYYY-MM-DD, YYYY/MM/DD.
    If multiple split dates are given, returns min(dates) for single date requirements.
    """
    parsed = _parse_all_ready_dates(val)
    return min(parsed) if parsed else None


def _bulk_upsert_ready_dates(payload):
    """
    Batch update hero_sku_ready_dates.
    payload: list of dicts with keys: sku, channel_name, month, revision, ready_dates (or ready_by_date), qty

    Behavior:
    For each (sku, channel_name, month, revision) provided in payload:
    1. Delete prior ready dates for that specific (sku, channel_name, month, revision).
    2. Insert new records for ALL parsed split dates.
    """
    if not payload:
        return
    from core.models.planner.hero_sku_targets import HeroSKUReadyDate

    keys_to_clear = set()
    items_to_insert = []

    for item in payload:
        sku_val = item.get("sku")
        ch_val = item.get("channel_name")
        m_val = item.get("month")
        rev_val = int(item.get("revision") or 0)
        qty_val = float(item.get("qty") or 0.0)

        raw_dates = item.get("ready_dates") or item.get("ready_by_date")
        if not raw_dates:
            continue

        if isinstance(raw_dates, list):
            parsed_dates = []
            for d in raw_dates:
                p = _parse_all_ready_dates(d)
                parsed_dates.extend(p)
        else:
            parsed_dates = _parse_all_ready_dates(raw_dates)

        if not parsed_dates:
            continue

        keys_to_clear.add((sku_val, ch_val, m_val, rev_val))

        for d_obj in parsed_dates:
            items_to_insert.append(
                {
                    "sku": sku_val,
                    "channel_name": ch_val,
                    "month": m_val,
                    "revision": rev_val,
                    "ready_by_date": d_obj,
                    "qty": qty_val,
                }
            )

    # Delete existing ready dates for updated (sku, channel_name, month, revision) pairs
    for sku_val, ch_val, m_val, rev_val in keys_to_clear:
        HeroSKUReadyDate.query.filter_by(
            sku=sku_val,
            channel_name=ch_val,
            month=m_val,
            revision=rev_val,
        ).delete(synchronize_session=False)

    # Insert new split date records
    for item in items_to_insert:
        new_rd = HeroSKUReadyDate(
            sku=item["sku"],
            channel_name=item["channel_name"],
            month=item["month"],
            revision=item["revision"],
            ready_by_date=item["ready_by_date"],
            qty=item["qty"],
        )
        db.session.add(new_rd)


def _bulk_upsert_mtd(payload):
    """
    Batch upsert into product_mtd_sales using PostgreSQL ON CONFLICT DO UPDATE.
    payload: list of dicts with keys: sku, channel_name, month,
             qty_mtd, sale_amount_mtd, target_qty, target_amount
    Only updates target_qty and target_amount — never touches sales columns.
    """
    if not payload:
        return
    for i in range(0, len(payload), 200):
        batch = payload[i : i + 200]
        stmt = pg_insert(ProductMTDSales).values(batch)
        stmt = stmt.on_conflict_do_update(
            constraint="unique_sku_channel_month_mtd",
            set_={
                "target_qty": stmt.excluded.target_qty,
                "target_amount": stmt.excluded.target_amount,
            },
        )
        db.session.execute(stmt)


# ── GET /hero/sku-candidates ──────────────────────────────────────────────────


@hero_planner_bp.route("/sku-candidates", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_sku_candidates(user_id, user_role):
    """Return all Finished Goods + Bundles as candidate Hero SKUs."""
    rows = (
        db.session.query(Product.sku, Product.name, Product.asp, Product.image_url)
        .filter((Product.type == TypeEnum.finished_goods) | (Product.is_bundle == True))
        .filter(Product.status == ProductStatusEnum.active)
        .order_by(Product.sku)
        .all()
    )
    return APIResponse.respond(
        {
            "candidates": [
                {
                    "sku": r.sku,
                    "name": r.name,
                    "asp": float(r.asp or 0),
                    "image_url": safe_image_url(r.image_url),
                }
                for r in rows
            ]
        },
        200,
    )


# ── PATCH /hero/planning/sku/<sku>/procurement-type ───────────────────────────


@hero_planner_bp.route("/planning/sku/<string:sku>/procurement-type", methods=["PATCH"])
@check_jwt
@role_required(ALLOWED_ROLES)
def update_sku_procurement_type(user_id, user_role, sku):
    """
    Instantly update the procurement type for a given SKU.
    """
    data = request.json or {}
    new_type_str = data.get("procurement_type")

    if not new_type_str or new_type_str not in ["Procured", "In-House"]:
        return APIResponse.respond({"error": "Invalid procurement type"}, 400)

    prod = Product.query.filter_by(sku=sku).first()
    if not prod:
        return APIResponse.respond({"error": "Product not found"}, 404)

    try:
        from core.models.product.product import ProcurementType, ProductProcurementType

        pt = ProcurementType.get_by_name(new_type_str)
        if not pt:
            pt = ProcurementType(name=new_type_str)
            db.session.add(pt)
            db.session.flush()

        # Delete any existing "In-House" or "Procured" mappings, preserve others like "Job Work"
        target_types = ProcurementType.query.filter(
            ProcurementType.name.in_(["In-House", "Procured"])
        ).all()
        target_type_ids = [t.id for t in target_types]

        if target_type_ids:
            ProductProcurementType.query.filter(
                ProductProcurementType.product_id == prod.id,
                ProductProcurementType.procurement_type_id.in_(target_type_ids),
            ).delete(synchronize_session=False)

        new_link = ProductProcurementType(product_id=prod.id, procurement_type_id=pt.id)
        db.session.add(new_link)
        db.session.commit()
        return APIResponse.respond({"message": "Updated successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── GET /hero/targets?month=YYYY-MM ───────────────────────────────────────────


@hero_planner_bp.route("/targets", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_targets(user_id, user_role):
    """
    Return the hero target grid for a given month.
    Response shape:
    {
        skus: [{ sku, name, asp, image_url, channels: { "Shopify": 0, ... } }]
    }
    """
    month = request.args.get("month")
    if not month:
        return APIResponse.respond({"error": "month param required (YYYY-MM)"}, 400)

    rev_param = request.args.get("revision")
    if rev_param is not None and rev_param.isdigit():
        revision = int(rev_param)
    else:
        revision = _get_latest_revision_for_month(month)

    rows = (
        db.session.query(
            HeroSKUTarget.sku,
            HeroSKUTarget.channel_name,
            HeroSKUTarget.sales_qty,
            HeroSKUTarget.inventory_qty,
            HeroSKUTarget.priority,
            HeroSKUTarget.asp,
        )
        .filter(HeroSKUTarget.month == month, HeroSKUTarget.revision == revision)
        .all()
    )

    from core.models.planner.hero_sku_targets import HeroSKUReadyDate

    ready_dates = (
        db.session.query(
            HeroSKUReadyDate.sku,
            HeroSKUReadyDate.channel_name,
            HeroSKUReadyDate.ready_by_date,
        )
        .filter(HeroSKUReadyDate.month == month, HeroSKUReadyDate.revision == revision)
        .all()
    )
    ready_date_list_map = {}
    for rd in ready_dates:
        if not rd.ready_by_date:
            continue
        key = (rd.sku, rd.channel_name)
        if key not in ready_date_list_map:
            ready_date_list_map[key] = []
        ready_date_list_map[key].append(rd.ready_by_date)

    ready_date_map = {
        k: ", ".join(d.strftime("%d-%m-%Y") for d in sorted(v))
        for k, v in ready_date_list_map.items()
    }

    # Build a sku → {channel: {sales_qty, inventory_qty}} map
    # Sanitise qtys: NaN / None → 0  (prevents invalid JSON output)
    sku_map: dict[str, dict] = {}
    for r in rows:
        if r.sku not in sku_map:
            sku_map[r.sku] = {
                ch: {
                    "sales_qty": 0,
                    "inventory_qty": 0,
                    "priority": "NORMAL",
                    "ready_by_date": None,
                }
                for ch in HERO_CHANNELS
            }

        sqty = r.sales_qty
        if sqty is None or (isinstance(sqty, float) and math.isnan(sqty)):
            sqty = 0
        iqty = r.inventory_qty
        if iqty is None or (isinstance(iqty, float) and math.isnan(iqty)):
            iqty = 0

        sku_map[r.sku][r.channel_name] = {
            "sales_qty": float(sqty),
            "inventory_qty": float(iqty),
            "priority": r.priority.name if r.priority else "NORMAL",
            "ready_by_date": ready_date_map.get((r.sku, r.channel_name), None),
            "asp": float(r.asp or 0),
        }

    locked = _is_month_locked(month, revision)
    allocations = {}
    mtd_map = {}  # sku -> channel -> { mtd_qty, mtd_amount }

    if locked:
        from core.models.planner.hero_sku_targets import HeroSKUAllocationLog
        from core.models.user.user import User

        logs = (
            db.session.query(HeroSKUAllocationLog, User.email.label("user_name"))
            .outerjoin(User, HeroSKUAllocationLog.allocated_by == User.id)
            .filter(HeroSKUAllocationLog.month == month)
            .order_by(HeroSKUAllocationLog.allocated_at.desc())
            .all()
        )

        for log, user_name in logs:
            sku = log.sku
            ch = log.channel_name

            if sku not in allocations:
                allocations[sku] = {}
            if ch not in allocations[sku]:
                allocations[sku][ch] = {"total_allocated": 0, "logs": []}

            allocations[sku][ch]["total_allocated"] += log.allocated_qty
            # Ensure timezone-aware serialization
            ts = log.allocated_at
            if ts:
                import pytz

                if ts.tzinfo is None:
                    # Old records stored via get_ist_now (naive string interpreted as UTC by PG)
                    ts = pytz.utc.localize(ts)
                ts_str = ts.astimezone(pytz.timezone("Asia/Kolkata")).isoformat()
            else:
                ts_str = None
            allocations[sku][ch]["logs"].append(
                {
                    "qty": log.allocated_qty,
                    "timestamp": ts_str,
                    "allocated_by": user_name or "System",
                }
            )

    # Always fetch live MTD sales data for SKUs in this month
    mtd_rows = (
        db.session.query(
            ProductMTDSales.sku,
            ProductMTDSales.channel_name,
            ProductMTDSales.qty_mtd,
            ProductMTDSales.sale_amount_mtd,
        )
        .filter(ProductMTDSales.month == month)
        .filter(ProductMTDSales.sku.in_(list(sku_map.keys())))
        .all()
    )
    for mr in mtd_rows:
        if mr.sku not in mtd_map:
            mtd_map[mr.sku] = {}
        mtd_map[mr.sku][mr.channel_name] = {
            "mtd_qty": float(mr.qty_mtd or 0),
            "mtd_amount": float(mr.sale_amount_mtd or 0),
        }

    if not sku_map:
        return APIResponse.respond(
            {"skus": [], "locked": locked, "allocations": allocations}, 200
        )

    # Fetch product details for these SKUs
    products = (
        db.session.query(Product.sku, Product.name, Product.asp, Product.image_url)
        .filter(Product.sku.in_(list(sku_map.keys())))
        .all()
    )
    product_map = {p.sku: p for p in products}

    result = []
    for sku, channels in sku_map.items():
        p = product_map.get(sku)
        # Merge MTD data into channels
        if sku in mtd_map:
            for ch_name in channels:
                mtd_ch = mtd_map.get(sku, {}).get(ch_name, {})
                channels[ch_name]["mtd_qty"] = mtd_ch.get("mtd_qty", 0)
                channels[ch_name]["mtd_amount"] = mtd_ch.get("mtd_amount", 0)
        result.append(
            {
                "sku": sku,
                "name": p.name if p else sku,
                "asp": float(p.asp or 0) if p else 0,
                "image_url": safe_image_url(p.image_url) if p else None,
                "channels": channels,
            }
        )

    # Fetch progress_date from TopSalesData
    progress_date_str = None
    if locked:
        from core.models.sales.sales_data import TopSalesData

        latest_date_row = (
            db.session.query(TopSalesData.metric_date)
            .order_by(TopSalesData.metric_date.desc())
            .first()
        )
        import datetime

        progress_date_str = (
            latest_date_row[0].isoformat()
            if latest_date_row
            else datetime.datetime.now().date().isoformat()
        )

    return APIResponse.respond(
        {
            "skus": result,
            "locked": locked,
            "revision": revision,
            "allocations": allocations,
            "progress_date": progress_date_str,
        },
        200,
    )


# ── POST /hero/targets ────────────────────────────────────────────────────────


@hero_planner_bp.route("/targets", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def save_hero_targets(user_id, user_role):
    """
    Upsert hero targets for a month (from the frontend grid Save button).
    Body:
    {
        "month": "2026-07",
        "targets": [
            { "sku": "HDC-001", "channel": "Shopify", "target_qty": 100 },
            ...
        ]
    }
    """
    data = request.json or {}
    month = data.get("month")
    targets = data.get("targets", [])
    revision = data.get("revision")
    if revision is None:
        revision = _get_latest_revision_for_month(month)
    else:
        try:
            revision = int(revision)
        except ValueError:
            revision = 0

    if not month:
        return APIResponse.respond({"error": "month is required"}, 400)

    # Guard: past months are read-only
    if month < _current_month():
        return APIResponse.respond(
            {
                "error": f"Month {month} is in the past and is read-only. No changes allowed."
            },
            400,
        )

    # Guard: manually locked months are read-only
    if _is_month_locked(month, revision):
        return APIResponse.respond(
            {
                "error": f"Month {month} revision {revision} is locked. Unlock it first to make changes."
            },
            423,
        )

    # Guard: if revision > 0, previous revision MUST be locked before editing/adding targets for new revision
    if revision > 0 and not _is_month_locked(month, revision - 1):
        return APIResponse.respond(
            {
                "error": f"Cannot save targets for Revision {revision} because Revision {revision - 1} for month {month} is not locked."
            },
            400,
        )

    # Fetch ASP and status for all SKUs in one query
    skus = list({t["sku"] for t in targets})
    products_info = (
        db.session.query(Product.sku, Product.asp, Product.status)
        .filter(Product.sku.in_(skus))
        .all()
    )
    asp_map = {p.sku: float(p.asp or 0) for p in products_info}
    status_map = {p.sku: p.status for p in products_info}

    # Validate existence
    missing_skus = set(skus) - set(status_map.keys())
    if missing_skus:
        return APIResponse.respond(
            {
                "error": f"The following SKUs do not exist in the product master: {', '.join(sorted(missing_skus))}. Changes not saved."
            },
            400,
        )

    # Validate active status
    inactive_skus = [
        sku for sku in skus if status_map.get(sku) != ProductStatusEnum.active
    ]
    if inactive_skus:
        return APIResponse.respond(
            {
                "error": f"The following SKUs are not active in the product master: {', '.join(sorted(inactive_skus))}. Changes not saved."
            },
            400,
        )

    # Load existing ready dates to check against unmodified ready dates
    existing_rds = (
        db.session.query(HeroSKUReadyDate)
        .filter(
            HeroSKUReadyDate.month == month,
            HeroSKUReadyDate.revision == revision,
            HeroSKUReadyDate.sku.in_(skus),
        )
        .all()
    )
    existing_rd_map = {(r.sku, r.channel_name): r.ready_by_date for r in existing_rds}
    existing_rd_set = {(r.sku, r.channel_name, r.ready_by_date) for r in existing_rds}

    prev_target_map = {}
    prev_rd_map = {}
    prev_rd_set = set()
    if revision > 0:
        prev_rev = revision - 1
        prev_targets = (
            db.session.query(HeroSKUTarget)
            .filter(
                HeroSKUTarget.month == month,
                HeroSKUTarget.revision == prev_rev,
                HeroSKUTarget.sku.in_(skus),
            )
            .all()
        )
        prev_target_map = {(t.sku, t.channel_name): t for t in prev_targets}
        prev_rds = (
            db.session.query(HeroSKUReadyDate)
            .filter(
                HeroSKUReadyDate.month == month,
                HeroSKUReadyDate.revision == prev_rev,
                HeroSKUReadyDate.sku.in_(skus),
            )
            .all()
        )
        prev_rd_map = {(r.sku, r.channel_name): r.ready_by_date for r in prev_rds}
        prev_rd_set = {(r.sku, r.channel_name, r.ready_by_date) for r in prev_rds}

    # Load existing targets to check inventory diffs and compute change logs
    existing_targets = (
        db.session.query(HeroSKUTarget)
        .filter(
            HeroSKUTarget.month == month,
            HeroSKUTarget.revision == revision,
            HeroSKUTarget.sku.in_(skus),
        )
        .all()
    )
    existing_target_map = {(t.sku, t.channel_name): t for t in existing_targets}

    # Guard: validate ready_by_date is not in the past and valid format, and ASP > 0 when sales_qty > 0.
    # Ready dates represent inventory fulfillment readiness. We only validate against past dates
    # if inventory quantity changed or if the ready date itself was newly added or modified.
    # Changing only sales quantity will NOT trigger past-date errors for existing ready dates.
    today_ist = datetime.now(pytz.timezone("Asia/Kolkata")).date()
    for t in targets:
        r_date_val = t.get("ready_by_date")
        sku_val = t.get("sku")
        ch_val = t.get("channel")
        sqty = _floor_int_qty(t.get("sales_qty", 0))
        iqty = _floor_int_qty(t.get("inventory_qty", 0))

        asp_raw = t.get("asp")
        try:
            asp_val = (
                float(asp_raw)
                if asp_raw is not None and str(asp_raw).strip() != ""
                else 0.0
            )
        except ValueError:
            asp_val = 0.0

        if asp_val <= 0:
            asp_val = float(asp_map.get(sku_val, 0.0))
            t["asp"] = asp_val

        # Guard: ASP must be > 0 when sales target is set (> 0)
        if sqty > 0 and asp_val <= 0:
            return APIResponse.respond(
                {
                    "error": f"ASP must be > 0 when sales target is set for SKU {sku_val} ({ch_val})."
                },
                400,
            )

        old_target = existing_target_map.get((sku_val, ch_val))
        if not old_target and revision > 0:
            old_target = prev_target_map.get((sku_val, ch_val))
        old_iqty = float(old_target.inventory_qty or 0) if old_target else 0.0
        inv_changed = (old_target is None and iqty > 0) or (
            round(old_iqty, 2) != round(iqty, 2)
        )

        if r_date_val:
            parsed_dates = _parse_all_ready_dates(r_date_val)
            if not parsed_dates and str(r_date_val).strip() != "":
                return APIResponse.respond(
                    {
                        "error": f"Invalid ready date format '{r_date_val}' for SKU {sku_val}. Ready date must be in DD-MM-YYYY format (e.g. 26-09-2026)."
                    },
                    400,
                )
            for d in parsed_dates:
                # If date was already in DB for this SKU and channel, it's not a newly added past date!
                is_existing_date = (sku_val, ch_val, d) in existing_rd_set or (
                    sku_val,
                    ch_val,
                    d,
                ) in prev_rd_set
                if d < today_ist:
                    if not is_existing_date:
                        return APIResponse.respond(
                            {
                                "error": f"Ready date {d.strftime('%d-%m-%Y')} for SKU {sku_val} ({ch_val}) is in the past. Ready dates must be today or in the future."
                            },
                            400,
                        )
                    elif inv_changed:
                        return APIResponse.respond(
                            {
                                "error": f"Cannot update inventory quantity with past ready date {d.strftime('%d-%m-%Y')} for SKU {sku_val} ({ch_val}). Ready dates must be today or in the future."
                            },
                            400,
                        )

    from core.models.user.user import User

    user_obj = db.session.get(User, user_id)
    user_name = (user_obj.name or user_obj.email) if user_obj else f"User #{user_id}"

    change_logs = []
    hero_payload = []
    mtd_payload = []
    ready_date_payload = []

    # SKUs that already carry a current/future target before this save.  Any
    # SKU targeted here that is absent from this set is newly targeted, and
    # gets an unallocated bucket opened at its live stock.
    _cm = _current_month()
    _prev_subq = _latest_rev_subquery()
    previously_targeted = {
        r[0]
        for r in db.session.query(HeroSKUTarget.sku)
        .join(
            _prev_subq,
            (HeroSKUTarget.month == _prev_subq.c.sub_month)
            & (HeroSKUTarget.revision == _prev_subq.c.max_rev),
        )
        .filter(HeroSKUTarget.sku.in_(skus), HeroSKUTarget.month >= _cm)
        .distinct()
        .all()
    }
    newly_targeted = set()
    # Per (sku, channel) inventory target movement, used to reconcile existing
    # virtual allocations after the save.  Kept per channel on purpose: netting
    # a SKU's channels together lets a cut on one channel pull stock onto
    # another.
    target_changes = []

    for t in targets:
        sku = t.get("sku")
        channel = t.get("channel")
        sqty = _floor_int_qty(t.get("sales_qty", 0))
        iqty = _floor_int_qty(t.get("inventory_qty", 0))
        asp_val = float(t.get("asp", 0))
        priority_str = t.get("priority", "NORMAL")
        r_date_val = t.get("ready_by_date")

        if not sku or not channel:
            continue

        hero_payload.append(
            {
                "sku": sku,
                "channel_name": channel,
                "month": month,
                "revision": revision,
                "sales_qty": sqty,
                "inventory_qty": iqty,
                "asp": asp_val,
                "priority": priority_str,
            }
        )

        if r_date_val:
            ready_date_payload.append(
                {
                    "sku": sku,
                    "channel_name": channel,
                    "month": month,
                    "revision": revision,
                    "ready_by_date": r_date_val,
                    "qty": iqty,
                }
            )

        # ── Diff logging with cross-revision baseline & zero-qty filtering ──
        old_target = existing_target_map.get((sku, channel))
        old_rd = existing_rd_map.get((sku, channel))
        if not old_target and revision > 0:
            old_target = prev_target_map.get((sku, channel))
            old_rd = prev_rd_map.get((sku, channel))

        old_sqty = float(old_target.sales_qty or 0) if old_target else 0.0
        old_iqty = float(old_target.inventory_qty or 0) if old_target else 0.0
        old_asp = float(old_target.asp or 0) if old_target else 0.0
        old_p = (
            (
                old_target.priority.name
                if hasattr(old_target.priority, "name")
                else str(old_target.priority or "NORMAL")
            )
            if old_target and old_target.priority
            else "NORMAL"
        )
        old_rd_str = old_rd.strftime("%d-%m-%Y") if old_rd else None

        has_old_qty = old_sqty > 0 or old_iqty > 0
        has_new_qty = sqty > 0 or iqty > 0

        # Track allocation-relevant movement for this SKU / channel.
        if iqty != old_iqty:
            target_changes.append(
                {
                    "sku": sku,
                    "channel": channel,
                    "old_qty": old_iqty,
                    "new_qty": iqty,
                }
            )
        if iqty > 0 and sku not in previously_targeted:
            newly_targeted.add(sku)

        # RULE: If neither old nor new has quantity, SKIP logging entirely!
        # (Zero quantities on a channel means no target exists or changed)
        if not has_old_qty and not has_new_qty:
            continue
        elif not has_old_qty and has_new_qty:
            # Newly added target for this channel!
            change_logs.append(
                HeroSKUTargetChangeLog(
                    month=month,
                    revision=revision,
                    sku=sku,
                    channel_name=channel,
                    action="ADDED",
                    field_name="target",
                    old_value="No target",
                    new_value=f"Sales: {sqty:g}, Inv: {iqty:g}, ASP: ₹{asp_val:g}, Priority: {priority_str}"
                    + (f", Ready: {r_date_val}" if r_date_val else ""),
                    source="MANUAL",
                    changed_by=user_id,
                    changed_by_name=user_name,
                )
            )
        else:
            # Channel had quantity before. Compare each field and log EXACT changes:
            if round(old_sqty, 2) != round(sqty, 2):
                change_logs.append(
                    HeroSKUTargetChangeLog(
                        month=month,
                        revision=revision,
                        sku=sku,
                        channel_name=channel,
                        action="UPDATED",
                        field_name="sales_qty",
                        old_value=f"{old_sqty:g}",
                        new_value=f"{sqty:g}",
                        source="MANUAL",
                        changed_by=user_id,
                        changed_by_name=user_name,
                    )
                )
            if round(old_iqty, 2) != round(iqty, 2):
                change_logs.append(
                    HeroSKUTargetChangeLog(
                        month=month,
                        revision=revision,
                        sku=sku,
                        channel_name=channel,
                        action="UPDATED",
                        field_name="inventory_qty",
                        old_value=f"{old_iqty:g}",
                        new_value=f"{iqty:g}",
                        source="MANUAL",
                        changed_by=user_id,
                        changed_by_name=user_name,
                    )
                )
            if (
                has_new_qty
                and round(old_asp, 2) != round(asp_val, 2)
                and (old_asp > 0 or asp_val > 0)
            ):
                change_logs.append(
                    HeroSKUTargetChangeLog(
                        month=month,
                        revision=revision,
                        sku=sku,
                        channel_name=channel,
                        action="UPDATED",
                        field_name="asp",
                        old_value=f"₹{old_asp:g}",
                        new_value=f"₹{asp_val:g}",
                        source="MANUAL",
                        changed_by=user_id,
                        changed_by_name=user_name,
                    )
                )
            if has_new_qty and old_p.upper() != priority_str.upper():
                change_logs.append(
                    HeroSKUTargetChangeLog(
                        month=month,
                        revision=revision,
                        sku=sku,
                        channel_name=channel,
                        action="UPDATED",
                        field_name="priority",
                        old_value=old_p,
                        new_value=priority_str,
                        source="MANUAL",
                        changed_by=user_id,
                        changed_by_name=user_name,
                    )
                )
            if (
                has_new_qty
                and (r_date_val or old_rd_str)
                and (r_date_val != old_rd_str)
            ):
                change_logs.append(
                    HeroSKUTargetChangeLog(
                        month=month,
                        revision=revision,
                        sku=sku,
                        channel_name=channel,
                        action="UPDATED",
                        field_name="ready_by_date",
                        old_value=old_rd_str or "None",
                        new_value=r_date_val or "None",
                        source="MANUAL",
                        changed_by=user_id,
                        changed_by_name=user_name,
                    )
                )

        # Sync to product_mtd_sales ONLY when there is an actual sales target
        if sqty > 0:
            asp = float(t.get("asp", 0)) or asp_map.get(sku, 0)
            mtd_payload.append(
                {
                    "sku": sku,
                    "channel_name": channel,
                    "month": month,
                    "qty_mtd": 0.0,
                    "sale_amount_mtd": 0.0,
                    "target_qty": sqty,
                    "target_amount": round(sqty * asp, 2),
                }
            )

    try:
        _bulk_upsert_hero(hero_payload)
        _bulk_upsert_ready_dates(ready_date_payload)
        _bulk_upsert_mtd(mtd_payload)
        if change_logs:
            db.session.add_all(change_logs)

        # Open a bucket for first-time targeted SKUs, then bring any existing
        # virtual allocations in step with the new target figures.
        seed_allocation_bucket_for_new_skus(newly_targeted)
        allocation_notes = reconcile_allocations_for_target_change(
            month, target_changes
        )

        db.session.commit()
        cache.clear()
        return APIResponse.respond(
            {
                "message": "Targets saved successfully",
                "revision": revision,
                "allocation_notes": allocation_notes,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── DELETE /hero/targets/<sku>/<month> ────────────────────────────────────────


@hero_planner_bp.route("/targets/<string:sku>/<string:month>", methods=["DELETE"])
@check_jwt
@role_required(ALLOWED_ROLES)
def delete_hero_sku_targets(user_id, user_role, sku, month):
    """
    Remove a SKU from the hero plan for a given month and revision.
    Zeroes out the matching MTD target rows too.
    """
    # Guard: past months are read-only
    if month < _current_month():
        return APIResponse.respond(
            {"error": f"Month {month} is in the past and is read-only. Cannot delete."},
            400,
        )

    rev_param = request.args.get("revision")
    if rev_param is not None and str(rev_param).strip() != "":
        try:
            rev_val = int(rev_param)
        except ValueError:
            rev_val = _get_latest_revision_for_month(month)
    else:
        rev_val = _get_latest_revision_for_month(month)

    # Guard: manually locked months are read-only
    if _is_month_locked(month, rev_val):
        return APIResponse.respond(
            {
                "error": f"Month {month} revision {rev_val} is locked. Unlock it first to make changes."
            },
            423,
        )

    try:
        from core.models.user.user import User

        user_obj = db.session.get(User, user_id)
        user_name = (
            (user_obj.name or user_obj.email) if user_obj else f"User #{user_id}"
        )

        # Collect which channels this SKU had targets for (before deleting)
        channels_to_zero = [
            r.channel_name
            for r in db.session.query(HeroSKUTarget.channel_name)
            .filter_by(sku=sku, month=month, revision=rev_val)
            .all()
        ]

        if not channels_to_zero:
            # Already deleted (e.g. double-click) — just return success
            return APIResponse.respond({"message": f"{sku} already removed"}, 200)

        # Bulk SQL DELETE — avoids autoflush SAWarning
        db.session.execute(
            sa_delete(HeroSKUTarget).where(
                HeroSKUTarget.sku == sku,
                HeroSKUTarget.month == month,
                HeroSKUTarget.revision == rev_val,
            )
        )

        db.session.execute(
            sa_delete(HeroSKUReadyDate).where(
                HeroSKUReadyDate.sku == sku,
                HeroSKUReadyDate.month == month,
                HeroSKUReadyDate.revision == rev_val,
            )
        )

        # Delete from ProductMTDSales as well
        db.session.execute(
            sa_delete(ProductMTDSales).where(
                ProductMTDSales.sku == sku,
                ProductMTDSales.month == month,
            )
        )

        # Log deletion
        del_log = HeroSKUTargetChangeLog(
            month=month,
            revision=rev_val,
            sku=sku,
            channel_name=None,
            action="REMOVED",
            field_name="sku_row",
            old_value=f"Target SKU removed from {len(channels_to_zero)} channels",
            new_value=None,
            source="MANUAL",
            changed_by=user_id,
            changed_by_name=user_name,
        )
        db.session.add(del_log)

        db.session.commit()
        cache.clear()
        return APIResponse.respond({"message": f"{sku} removed from hero plan"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── GET /hero/targets/change-logs ─────────────────────────────────────────────


@hero_planner_bp.route("/targets/change-logs", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_target_change_logs(user_id, user_role):
    """
    Fetch paginated target change logs.
    Query params:
        month (required): "2026-06"
        revision (optional): int
        sku (optional): string
        channel (optional): string
        limit (optional): int, default 5
        offset (optional): int, default 0
    """
    month = request.args.get("month")
    months = request.args.get("months")
    field_name = request.args.get("field_name")
    revision = request.args.get("revision")
    sku = request.args.get("sku")
    channel = request.args.get("channel")
    try:
        limit = max(1, min(100, int(request.args.get("limit", 10))))
    except (ValueError, TypeError):
        limit = 10
    try:
        offset = max(0, int(request.args.get("offset", 0)))
    except (ValueError, TypeError):
        offset = 0

    query = HeroSKUTargetChangeLog.query

    if month and month.strip() and month.strip().upper() != "ALL":
        query = query.filter(HeroSKUTargetChangeLog.month == month.strip())
    elif months:
        m_list = [m.strip() for m in months.split(",") if m.strip()]
        if m_list:
            query = query.filter(HeroSKUTargetChangeLog.month.in_(m_list))

    if field_name:
        query = query.filter(
            (HeroSKUTargetChangeLog.field_name == field_name)
            | (HeroSKUTargetChangeLog.action.in_(["ADDED", "REMOVED"]))
        )

    if (
        revision is not None
        and str(revision).strip() != ""
        and str(revision).strip().lower() != "all"
    ):
        try:
            query = query.filter(HeroSKUTargetChangeLog.revision == int(revision))
        except ValueError:
            pass

    parent_bom_skus = {}
    if sku and sku != "GRAND TOTALS" and sku != "ALL":
        target_skus = [sku.strip().upper()]
        # Also find parent bundles if this SKU is a component
        p_obj = _get_product_by_sku(sku.strip().upper())
        if p_obj:
            from core.models.product.BOMMaterial import BOMMaterial
            from core.models.product.bombing import ProductBOM, ProductBombing

            bm_parents = (
                db.session.query(BOMMaterial.parent_id, BOMMaterial.qty_per_unit)
                .filter(BOMMaterial.component_id == p_obj.id)
                .all()
            )
            for pid, b_qty in bm_parents:
                parent_p = _get_product_by_id(pid)
                if parent_p and getattr(parent_p, "is_bundle", False):
                    target_skus.append(parent_p.sku)
                    parent_bom_skus[parent_p.sku] = float(b_qty or 1.0)

            pb_parents = (
                db.session.query(ProductBOM.parent_id, ProductBOM.qty_per_unit)
                .filter(ProductBOM.component_id == p_obj.id)
                .all()
            )
            for pid, b_qty in pb_parents:
                parent_p = _get_product_by_id(pid)
                if parent_p and getattr(parent_p, "is_bundle", False):
                    target_skus.append(parent_p.sku)
                    parent_bom_skus.setdefault(parent_p.sku, float(b_qty or 1.0))

            pbg_parents = (
                db.session.query(ProductBombing.product_id)
                .filter(ProductBombing.sku == p_obj.sku)
                .all()
            )
            for (pid,) in pbg_parents:
                parent_p = _get_product_by_id(pid)
                if parent_p and getattr(parent_p, "is_bundle", False):
                    target_skus.append(parent_p.sku)
                    parent_bom_skus.setdefault(parent_p.sku, 1.0)

        target_skus = list(set(target_skus))
        if len(target_skus) == 1:
            query = query.filter(HeroSKUTargetChangeLog.sku == target_skus[0])
        else:
            query = query.filter(HeroSKUTargetChangeLog.sku.in_(target_skus))

    if channel and channel != "Total Qty" and channel.lower() != "all":
        query = query.filter(HeroSKUTargetChangeLog.channel_name == channel.strip())

    total_count = query.count()
    logs = (
        query.order_by(HeroSKUTargetChangeLog.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    import re

    items = []
    for log in logs:
        delta_val = None
        if log.field_name == "inventory_qty" and log.action == "UPDATED":
            try:
                delta_val = round(
                    float(log.new_value or 0) - float(log.old_value or 0), 2
                )
            except (ValueError, TypeError):
                pass
        elif log.action == "ADDED":
            m = re.search(r"Inv:\s*([0-9.]+)", str(log.new_value or ""))
            if m:
                try:
                    delta_val = round(float(m.group(1)), 2)
                except (ValueError, TypeError):
                    pass
            else:
                try:
                    delta_val = round(float(log.new_value or 0), 2)
                except (ValueError, TypeError):
                    pass
        elif log.action == "REMOVED":
            m = re.search(r"Inv:\s*([0-9.]+)", str(log.old_value or ""))
            if m:
                try:
                    delta_val = round(-float(m.group(1)), 2)
                except (ValueError, TypeError):
                    pass
            else:
                try:
                    delta_val = round(-float(log.old_value or 0), 2)
                except (ValueError, TypeError):
                    pass

        is_parent = bool(sku and sku != "ALL" and log.sku != sku.strip().upper())
        parent_bom_qty = parent_bom_skus.get(log.sku, 1.0) if is_parent else 1.0
        eff_delta = (
            round(delta_val * parent_bom_qty, 2)
            if delta_val is not None and is_parent
            else delta_val
        )

        items.append(
            {
                "id": log.id,
                "month": log.month,
                "revision": log.revision,
                "sku": log.sku,
                "target_sku": sku if is_parent else log.sku,
                "is_parent_bundle": is_parent,
                "parent_bundle_sku": log.sku if is_parent else None,
                "bom_qty": parent_bom_qty,
                "effective_delta": eff_delta,
                "channel_name": log.channel_name,
                "action": log.action,
                "field_name": log.field_name,
                "old_value": log.old_value,
                "new_value": log.new_value,
                "delta": delta_val,
                "source": log.source,
                "changed_by": log.changed_by,
                "changed_by_name": log.changed_by_name,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
        )

    return APIResponse.respond(
        {
            "total": total_count,
            "limit": limit,
            "offset": offset,
            "has_more": (offset + len(logs)) < total_count,
            "logs": items,
        },
        200,
    )


# ── GET /hero/channels ────────────────────────────────────────────────────────


@hero_planner_bp.route("/channels", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_channels(user_id, user_role):
    return APIResponse.respond({"channels": HERO_CHANNELS}, 200)


@hero_planner_bp.route("/planning/revisions/<string:month>", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_month_revisions(user_id, user_role, month):
    """
    Return all available revision numbers and their lock status for a given month.
    """
    from sqlalchemy import distinct

    rev_rows = (
        db.session.query(distinct(HeroSKUTarget.revision))
        .filter(HeroSKUTarget.month == month)
        .all()
    )
    revisions = sorted([r[0] for r in rev_rows if r[0] is not None])
    if not revisions:
        revisions = [0]

    locks = (
        db.session.query(HeroMonthLock.revision)
        .filter(HeroMonthLock.month == month)
        .all()
    )
    locked_revisions = set(l[0] for l in locks)

    latest_rev = max(revisions)
    res = []
    for rev in revisions:
        res.append(
            {
                "revision": rev,
                "locked": rev in locked_revisions,
                "is_latest": rev == latest_rev,
            }
        )

    return APIResponse.respond(
        {"month": month, "revisions": res, "latest_revision": latest_rev}, 200
    )


# ── GET /hero/lock-status?month=YYYY-MM ───────────────────────────────────────


@hero_planner_bp.route("/lock-status", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_lock_status(user_id, user_role):
    """Return whether a month and revision is manually locked."""
    month = request.args.get("month")
    if not month:
        return APIResponse.respond({"error": "month param required (YYYY-MM)"}, 400)
    rev_param = request.args.get("revision")
    rev = (
        int(rev_param)
        if rev_param and rev_param.isdigit()
        else _get_latest_revision_for_month(month)
    )
    locked = _is_month_locked(month, rev)
    return APIResponse.respond({"month": month, "revision": rev, "locked": locked}, 200)


# ── POST /hero/lock-month ─────────────────────────────────────────────────────


@hero_planner_bp.route("/lock-month", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def toggle_hero_lock_month(user_id, user_role):
    """
    Toggle the lock state of a month revision.
    Body: { "month": "2026-06", "revision": 0 }
    """
    data = request.json or {}
    month = data.get("month")
    rev_val = data.get("revision")
    if not month:
        return APIResponse.respond({"error": "month is required"}, 400)

    if rev_val is None:
        rev_val = _get_latest_revision_for_month(month)
    else:
        try:
            rev_val = int(rev_val)
        except ValueError:
            rev_val = 0

    if month < _current_month():
        return APIResponse.respond(
            {
                "error": f"Month {month} is in the past and is already read-only. Locking is not needed."
            },
            400,
        )

    try:
        existing = db.session.get(HeroMonthLock, (month, rev_val))
        if existing:
            # Unlock: Cannot unlock if higher revision is locked
            higher_locked = (
                db.session.query(HeroMonthLock)
                .filter(HeroMonthLock.month == month, HeroMonthLock.revision > rev_val)
                .first()
            )
            if higher_locked:
                return APIResponse.respond(
                    {
                        "error": f"Cannot unlock Revision {rev_val} for month {month} because Revision {higher_locked.revision} is locked. Unlock higher revisions first."
                    },
                    400,
                )
            db.session.delete(existing)
            db.session.commit()
            cache.clear()
            return APIResponse.respond(
                {"month": month, "revision": rev_val, "locked": False}, 200
            )
        else:
            # Lock: Cannot lock if previous revision is not locked (for revision > 0)
            if rev_val > 0 and not _is_month_locked(month, rev_val - 1):
                return APIResponse.respond(
                    {
                        "error": f"Cannot lock Revision {rev_val} for month {month} because Revision {rev_val - 1} is not locked."
                    },
                    400,
                )
            lock = HeroMonthLock(month=month, revision=rev_val, locked_by=user_id)
            db.session.add(lock)
            db.session.commit()
            cache.clear()
            return APIResponse.respond(
                {"month": month, "revision": rev_val, "locked": True}, 200
            )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── GET /hero/targets/template-months ─────────────────────────────────────


@hero_planner_bp.route("/targets/template-months", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_template_months(user_id, user_role):
    """
    Return eligible months for downloading target template:
    - Excludes past months (< current month).
    - Includes current month.
    - Includes future months ONLY IF they have at least 1 SKU target in HeroSKUTarget.
    For each month, returns latest_revision, is_locked, target_revision, and sku_count.
    """
    from datetime import datetime, timedelta, date
    from sqlalchemy import distinct

    cur_m = _current_month()
    try:
        # Fetch distinct months >= cur_m that have targets
        months_with_targets = (
            db.session.query(distinct(HeroSKUTarget.month))
            .filter(HeroSKUTarget.month >= cur_m)
            .all()
        )
        target_month_set = {m[0] for m in months_with_targets if m[0]}
        # Current month is always included
        eligible_months = sorted(list(target_month_set | {cur_m}))

        result = []
        for m in eligible_months:
            latest_rev = _get_latest_revision_for_month(m)
            locked = _is_month_locked(m, latest_rev)
            target_rev = (latest_rev + 1) if locked else latest_rev
            sku_count = (
                db.session.query(distinct(HeroSKUTarget.sku))
                .filter(HeroSKUTarget.month == m, HeroSKUTarget.revision == latest_rev)
                .count()
            )
            try:
                m_dt = datetime.strptime(m, "%Y-%m")
                m_name = m_dt.strftime("%B %Y")
            except Exception:
                m_name = m

            result.append(
                {
                    "month": m,
                    "month_name": m_name,
                    "latest_revision": latest_rev,
                    "is_locked": locked,
                    "target_revision": target_rev,
                    "sku_count": sku_count,
                    "is_current_month": (m == cur_m),
                    "is_new_month": False,
                }
            )

        # Append next upcoming month as "New Month" (starting at Revision 0)
        if eligible_months:
            highest_m = max(eligible_months)
            try:
                h_year, h_month = map(int, highest_m.split("-"))
                if h_month == 12:
                    next_m_str = f"{h_year + 1:04d}-01"
                else:
                    next_m_str = f"{h_year:04d}-{h_month + 1:02d}"
                next_dt = datetime.strptime(next_m_str, "%Y-%m")
                next_m_name = next_dt.strftime("%B %Y")
            except Exception:
                next_m_str = ""
                next_m_name = ""

            if next_m_str:
                result.append(
                    {
                        "month": next_m_str,
                        "month_name": next_m_name,
                        "latest_revision": 0,
                        "is_locked": False,
                        "target_revision": 0,
                        "sku_count": 0,
                        "is_current_month": False,
                        "is_new_month": True,
                    }
                )

        return APIResponse.respond({"months": result}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


# ── POST /hero/targets/download-template ──────────────────────────────────


@hero_planner_bp.route("/targets/download-template", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def download_hero_targets_template(user_id, user_role):
    """
    Download CSV template pre-filled with the latest revision data
    for the selected months.
    Columns:
      SKU, Month, Revision, <Channel>_Inventory, <Channel>_Sales, <Channel>_Priority, <Channel>_Ready_Date, <Channel>_asp
    """
    import csv
    from io import StringIO
    from flask import Response

    data = request.get_json() or {}
    months = data.get("months", [])
    if not isinstance(months, list) or not months:
        return APIResponse.respond(
            {"error": "months must be a non-empty list of YYYY-MM strings"}, 400
        )

    cur_m = _current_month()
    # Filter and sort months
    valid_months = sorted(
        list(
            set(
                str(m).strip()
                for m in months
                if re.match(r"^\d{4}-\d{2}$", str(m).strip())
                and str(m).strip() >= cur_m
            )
        )
    )

    if not valid_months:
        return APIResponse.respond(
            {"error": "No valid future or current months selected"}, 400
        )

    # Headers
    headers = ["SKU", "Month", "Revision"]
    for ch in HERO_CHANNELS:
        headers.extend(
            [
                f"{ch}_Inventory",
                f"{ch}_Sales",
                f"{ch}_Priority",
                f"{ch}_Ready_Date",
                f"{ch}_asp",
            ]
        )

    all_rows = []

    # Pre-fetch product ASPs
    product_asps = dict(db.session.query(Product.sku, Product.asp).all())

    for m in valid_months:
        latest_rev = _get_latest_revision_for_month(m)
        locked = _is_month_locked(m, latest_rev)
        target_rev = (latest_rev + 1) if locked else latest_rev

        # Fetch targets for (m, latest_rev)
        targets = (
            db.session.query(HeroSKUTarget)
            .filter(HeroSKUTarget.month == m, HeroSKUTarget.revision == latest_rev)
            .all()
        )

        # Fetch ready dates for (m, latest_rev)
        ready_dates = (
            db.session.query(HeroSKUReadyDate)
            .filter(
                HeroSKUReadyDate.month == m, HeroSKUReadyDate.revision == latest_rev
            )
            .all()
        )
        rd_map = {}
        for rd in ready_dates:
            if rd.ready_by_date:
                key = (rd.sku, rd.channel_name)
                rd_map.setdefault(key, []).append(rd.ready_by_date)

        if targets:
            # Group by SKU
            sku_targets = {}
            for t in targets:
                sku_targets.setdefault(t.sku, {})[t.channel_name] = t

            for sku in sorted(sku_targets.keys()):
                ch_map = sku_targets[sku]
                row = [sku, m, str(target_rev)]
                for ch in HERO_CHANNELS:
                    t = ch_map.get(ch)
                    inv_qty = (
                        t.inventory_qty if (t and t.inventory_qty is not None) else 0
                    )
                    sales_qty = t.sales_qty if (t and t.sales_qty is not None) else 0
                    prio = t.priority.name if (t and t.priority) else "NORMAL"

                    dates = sorted(rd_map.get((sku, ch), []))
                    rd_str = (
                        ", ".join(_format_date_dd_mm_yyyy(d) for d in dates)
                        if dates
                        else ""
                    )

                    target_asp = (
                        t.asp
                        if (t and t.asp is not None and t.asp > 0)
                        else product_asps.get(sku, 0)
                    )
                    try:
                        asp_val = float(target_asp or 0)
                    except Exception:
                        asp_val = 0.0

                    inv_str = (
                        str(int(inv_qty))
                        if float(inv_qty).is_integer()
                        else str(inv_qty)
                    )
                    sales_str = (
                        str(int(sales_qty))
                        if float(sales_qty).is_integer()
                        else str(sales_qty)
                    )
                    asp_str = (
                        str(int(asp_val))
                        if float(asp_val).is_integer()
                        else str(asp_val)
                    )

                    row.extend([inv_str, sales_str, prio, rd_str, asp_str])
                all_rows.append(row)
        else:
            # For new month (or months with no targets yet), provide only the sample SKU row demonstrating system format
            sample_m_parts = m.split("-")
            sample_dd_mm_yyyy = (
                f"15-{sample_m_parts[1]}-{sample_m_parts[0]}"
                if len(sample_m_parts) == 2
                else "15-11-2026"
            )
            sample_row = ["SAMPLE-SKU-001", m, str(target_rev)]
            for ch in HERO_CHANNELS:
                if ch == "Shopify":
                    sample_row.extend(["100", "100", "HERO", sample_dd_mm_yyyy, "499"])
                elif ch == "Blinkit":
                    sample_row.extend(["50", "50", "NORMAL", sample_dd_mm_yyyy, "499"])
                else:
                    sample_row.extend(["0", "0", "NORMAL", "", "499"])
            all_rows.append(sample_row)

    out = StringIO()
    writer = csv.writer(out)
    writer.writerow(headers)
    for r in all_rows:
        writer.writerow(r)

    csv_data = out.getvalue()
    filename = (
        f"hero_sku_targets_template_{'_'.join(valid_months)}.csv"
        if len(valid_months) <= 3
        else "hero_sku_targets_template.csv"
    )

    return Response(
        csv_data,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "Content-Type": "text/csv; charset=utf-8",
        },
    )


# ── POST /hero/targets/bulk-upload ───────────────────────────────────────

REQUIRED_COLS = {"sku", "month"}


@hero_planner_bp.route("/targets/bulk-upload", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def bulk_upload_hero_targets(user_id, user_role):
    """
    Accept a CSV or XLSX file with columns:
        SKU | Month | Shopify | Blinkit | Nordstrom | Nykaa | Nykaa Fashion |
        Myntraa | AJIODS | Amazon.in | Flipkart | Offline Orders

    Month column: YYYY-MM format (e.g. 2026-07).
    Only cells with a real number > 0 are synced to product_mtd_sales.
    Blank cells are SKIPPED (never overwrite existing values).
    Uses batch ON CONFLICT DO UPDATE for speed.
    """
    if "file" not in request.files:
        return APIResponse.respond({"error": "No file uploaded"}, 400)

    file = request.files["file"]
    filename = file.filename or ""

    try:
        raw = file.read()
        if filename.lower().endswith(".csv"):
            df = pd.read_csv(io.BytesIO(raw), dtype=str)
        else:
            df = pd.read_excel(io.BytesIO(raw), dtype=str)
    except Exception as e:
        return APIResponse.respond({"error": f"Cannot read file: {e}"}, 400)

    # Normalise column names: strip, lowercase
    df.columns = [c.strip().lower() for c in df.columns]

    missing = REQUIRED_COLS - set(df.columns)
    if missing:
        return APIResponse.respond(
            {"error": f"Missing required columns: {', '.join(missing)}"},
            400,
        )

    channel_cols_map = {ch.lower(): ch for ch in HERO_CHANNELS}

    # Check if there are any valid channel columns (either direct name or _sales/_inventory/_ready_date suffix)
    has_valid_channel_col = False
    for col in df.columns:
        if (
            col in channel_cols_map
            or col.endswith("_sales")
            and col[:-6] in channel_cols_map
            or col.endswith("_inventory")
            and col[:-10] in channel_cols_map
            or col.endswith("_priority")
            and col[:-9] in channel_cols_map
            or col.endswith("_ready_date")
            and col[:-11] in channel_cols_map
            or col.endswith("_ready_dates")
            and col[:-12] in channel_cols_map
            or col.endswith("_readydate")
            and col[:-10] in channel_cols_map
            or col.endswith("_ready_by_date")
            and col[:-14] in channel_cols_map
        ):
            has_valid_channel_col = True
            break

    if not has_valid_channel_col:
        return APIResponse.respond(
            {
                "error": "No valid channel columns found. Expected format like 'Shopify_Sales', 'Shopify_Inventory', or 'Shopify_Ready_Date'."
            },
            400,
        )

    # ── Filter out rows where all channel values are empty or zero ────────────
    # E.g. SKU rows where sales qty and inventory qty are empty or 0 across all channels.
    # We skip them completely from validation, inserting, and updating.
    def _is_actionable_row(row_series):
        row_dict = row_series.to_dict()
        for ch in HERO_CHANNELS:
            ch_lower = ch.lower()
            raw_sales = str(
                row_dict.get(f"{ch_lower}_sales") or row_dict.get(ch_lower) or ""
            ).strip()
            raw_inv = str(row_dict.get(f"{ch_lower}_inventory") or "").strip()
            raw_rd = str(
                row_dict.get(f"{ch_lower}_ready_date")
                or row_dict.get(f"{ch_lower}_ready_dates")
                or row_dict.get(f"{ch_lower}_readydate")
                or row_dict.get(f"{ch_lower}_ready_by_date")
                or ""
            ).strip()

            if raw_sales and raw_sales.lower() != "nan":
                if _floor_int_qty(raw_sales) > 0:
                    return True

            if raw_inv and raw_inv.lower() != "nan":
                if _floor_int_qty(raw_inv) > 0:
                    return True

            if raw_rd and raw_rd.lower() != "nan":
                return True

        return False

    active_mask = df.apply(_is_actionable_row, axis=1)
    df = df[active_mask].copy()

    if df.empty:
        return APIResponse.respond(
            {
                "message": "All SKU rows in the sheet were empty or had 0 quantities across all channels. No targets were processed.",
                "saved_count": 0,
            },
            200,
        )

    # Uppercase the SKUs from the actionable rows in the file, ignoring sample template rows
    skus_in_file = [
        str(x).strip().upper()
        for x in df["sku"].dropna().unique().tolist()
        if str(x).strip()
        and not str(x).strip().upper().startswith(("SAMPLE", "EXAMPLE"))
    ]

    from core.models.product.product import Product, ProductStatusEnum

    # Pre-load ASP and status for all SKUs that appear in the file (single query)
    products_info = (
        db.session.query(Product.sku, Product.asp, Product.status)
        .filter(Product.sku.in_(skus_in_file))
        .all()
    )
    asp_map = {p.sku: float(p.asp or 0) for p in products_info}
    status_map = {p.sku: p.status for p in products_info}

    # Pre-validate which SKUs exist in our product table
    valid_skus = set(status_map.keys())
    missing_skus = set(skus_in_file) - valid_skus
    created_skus_count = 0

    if missing_skus:
        return APIResponse.respond(
            {
                "error": f"The following SKUs do not exist in the product master: {', '.join(sorted(missing_skus))}. Upload aborted."
            },
            400,
        )

    # Pre-validate that all SKUs are active
    inactive_skus = [
        sku for sku in skus_in_file if status_map.get(sku) != ProductStatusEnum.active
    ]
    if inactive_skus:
        return APIResponse.respond(
            {
                "error": f"The following SKUs are not active in the product master: {', '.join(sorted(inactive_skus))}. Upload aborted."
            },
            400,
        )

    hero_payload = []
    mtd_payload = []
    ready_date_payload = []
    today_ist = datetime.now(pytz.timezone("Asia/Kolkata")).date()
    cur_m = _current_month()
    validation_errors = []

    # Pre-fetch existing ready dates and targets to allow unmodified existing dates without false past-date errors
    months_in_file = list(
        {
            str(r.get("month") or "").strip()
            for _, r in df.iterrows()
            if str(r.get("month") or "").strip()
        }
    )
    existing_rds = (
        db.session.query(HeroSKUReadyDate)
        .filter(
            HeroSKUReadyDate.month.in_(months_in_file),
            HeroSKUReadyDate.sku.in_(skus_in_file),
        )
        .all()
    )
    existing_rd_set = {
        (r.month, r.revision, r.sku, r.channel_name, r.ready_by_date)
        for r in existing_rds
    }
    existing_targets = (
        db.session.query(HeroSKUTarget)
        .filter(
            HeroSKUTarget.month.in_(months_in_file),
            HeroSKUTarget.sku.in_(skus_in_file),
        )
        .all()
    )
    existing_target_map = {
        (t.month, t.revision, t.sku, t.channel_name): t for t in existing_targets
    }

    # ── Phase 1: All-or-Nothing Pre-validation (Zero DB writes) ───────────────
    for idx, row in df.iterrows():
        sku = str(row.get("sku") or "").strip().upper()
        month = str(row.get("month") or "").strip()
        rev_raw = str(row.get("revision") or row.get("rev") or "0").strip()

        if not sku and not month:
            continue

        if sku.startswith(("SAMPLE", "EXAMPLE")):
            continue

        if not sku or not month:
            validation_errors.append(f"Row {idx + 2}: SKU and Month are required.")
            continue

        if not re.match(r"^\d{4}-\d{2}$", month):
            validation_errors.append(
                f"Row {idx + 2}: invalid month '{month}' — use YYYY-MM format."
            )
            continue

        try:
            rev_val = int(float(rev_raw)) if rev_raw and rev_raw.lower() != "nan" else 0
        except ValueError:
            validation_errors.append(
                f"Row {idx + 2}: invalid revision number '{rev_raw}'."
            )
            continue

        if month < cur_m:
            validation_errors.append(
                f"Row {idx + 2}: month '{month}' is in the past (read-only)."
            )
            continue

        if _is_month_locked(month, rev_val):
            validation_errors.append(
                f"Row {idx + 2}: Month {month} (Rev {rev_val}) is locked. Cannot upload to locked revision."
            )
            continue

        latest_rev = _get_latest_revision_for_month(month)
        if rev_val < latest_rev:
            validation_errors.append(
                f"Row {idx + 2}: Revision {rev_val} for month {month} is an older revision (latest is {latest_rev}). Edits are strictly allowed for the latest revision only."
            )
            continue

        if rev_val > latest_rev + 1:
            validation_errors.append(
                f"Row {idx + 2}: Revision {rev_val} for month {month} is invalid. Revisions must increment sequentially (latest is {latest_rev})."
            )
            continue

        if rev_val > 0 and not _is_month_locked(month, rev_val - 1):
            validation_errors.append(
                f"Row {idx + 2}: Revision {rev_val} cannot be uploaded for month {month} because Revision {rev_val - 1} is not locked."
            )
            continue

        if sku not in valid_skus:
            validation_errors.append(
                f"Row {idx + 2}: SKU '{sku}' does not exist in product master."
            )
            continue

        if status_map.get(sku) != ProductStatusEnum.active:
            validation_errors.append(
                f"Row {idx + 2}: SKU '{sku}' is inactive in product master."
            )
            continue

        # Check ready date rules: must not be in the past
        for ch in HERO_CHANNELS:
            ch_lower = ch.lower()

            raw_sales = str(
                row.get(f"{ch_lower}_sales") or row.get(ch_lower) or ""
            ).strip()
            raw_asp = str(row.get(f"{ch_lower}_asp") or "").strip()
            sqty = _floor_int_qty(raw_sales)

            # Guard: validate ASP > 0 when sales target is set (> 0)
            if sqty > 0:
                asp_val = 0.0
                if raw_asp and raw_asp.lower() != "nan":
                    try:
                        asp_val = float(raw_asp)
                    except ValueError:
                        asp_val = 0.0
                if asp_val <= 0:
                    asp_val = float(asp_map.get(sku, 0))

                if asp_val <= 0:
                    validation_errors.append(
                        f"Row {idx + 2}, channel '{ch}': ASP must be > 0 when sales target is > 0."
                    )

            raw_inv = str(row.get(f"{ch_lower}_inventory") or "").strip()
            new_iqty = _floor_int_qty(raw_inv)
            old_target = existing_target_map.get((month, rev_val, sku, ch))
            if not old_target and rev_val > 0:
                old_target = existing_target_map.get((month, rev_val - 1, sku, ch))
            old_iqty = float(old_target.inventory_qty or 0) if old_target else 0.0
            inv_changed = (old_target is None and new_iqty > 0) or (
                round(old_iqty, 2) != round(new_iqty, 2)
            )

            raw_rd = str(
                row.get(f"{ch_lower}_ready_date")
                or row.get(f"{ch_lower}_ready_dates")
                or row.get(f"{ch_lower}_readydate")
                or row.get(f"{ch_lower}_ready_by_date")
                or ""
            ).strip()

            if raw_rd and raw_rd.lower() != "nan":
                parsed_dates = _parse_all_ready_dates(raw_rd)
                if not parsed_dates:
                    validation_errors.append(
                        f"Row {idx + 2}, channel '{ch}': invalid date format '{raw_rd}' — use DD-MM-YYYY."
                    )
                else:
                    target_year, target_month = map(int, month.split("-"))
                    for d in parsed_dates:
                        is_existing_date = (
                            month,
                            rev_val,
                            sku,
                            ch,
                            d,
                        ) in existing_rd_set or (
                            month,
                            rev_val - 1,
                            sku,
                            ch,
                            d,
                        ) in existing_rd_set
                        if d < today_ist:
                            if not is_existing_date:
                                validation_errors.append(
                                    f"Row {idx + 2}, channel '{ch}': ready date {d.strftime('%d-%m-%Y')} is in the past. Ready dates must be current or future dates."
                                )
                            elif inv_changed:
                                validation_errors.append(
                                    f"Row {idx + 2}, channel '{ch}': Cannot update inventory quantity with past ready date {d.strftime('%d-%m-%Y')}."
                                )
                        elif d.year > target_year or (
                            d.year == target_year and d.month > target_month
                        ):
                            validation_errors.append(
                                f"Row {idx + 2}, channel '{ch}': ready date {d.strftime('%d-%m-%Y')} is in a future month relative to the target month {month}."
                            )

    # REJECT ENTIRE SHEET IF ANY VALIDATION ERROR OCCURRED (NO PARTIAL SAVES)
    if validation_errors:
        return APIResponse.respond(
            {
                "error": f"Upload aborted ({len(validation_errors)} error{'s' if len(validation_errors) > 1 else ''} found). No rows were saved:\n• "
                + "\n• ".join(validation_errors[:10])
            },
            400,
        )

    # ── Phase 2: Build Payloads for Bulk Insertion ───────────────────────────
    from core.models.user.user import User

    user_obj = db.session.get(User, user_id)
    user_name = (user_obj.name or user_obj.email) if user_obj else f"User #{user_id}"

    # Pre-fetch existing targets and ready dates for diffing
    months_in_file = list(
        {
            str(r.get("month") or "").strip()
            for _, r in df.iterrows()
            if str(r.get("month") or "").strip()
        }
    )
    existing_targets = (
        db.session.query(HeroSKUTarget)
        .filter(
            HeroSKUTarget.month.in_(months_in_file),
            HeroSKUTarget.sku.in_(skus_in_file),
        )
        .all()
    )
    existing_target_map = {
        (t.month, t.revision, t.sku, t.channel_name): t for t in existing_targets
    }

    existing_rds = (
        db.session.query(HeroSKUReadyDate)
        .filter(
            HeroSKUReadyDate.month.in_(months_in_file),
            HeroSKUReadyDate.sku.in_(skus_in_file),
        )
        .all()
    )
    existing_rd_map = {
        (r.month, r.revision, r.sku, r.channel_name): r.ready_by_date
        for r in existing_rds
    }

    # Allocation bookkeeping, mirroring save_hero_targets. A sheet can span
    # several months, so target movements are collected per month and
    # reconciled month by month.
    _cm_bulk = _current_month()
    _bulk_subq = _latest_rev_subquery()
    previously_targeted_bulk = {
        r[0]
        for r in db.session.query(HeroSKUTarget.sku)
        .join(
            _bulk_subq,
            (HeroSKUTarget.month == _bulk_subq.c.sub_month)
            & (HeroSKUTarget.revision == _bulk_subq.c.max_rev),
        )
        .filter(
            HeroSKUTarget.sku.in_(skus_in_file),
            HeroSKUTarget.month >= _cm_bulk,
        )
        .distinct()
        .all()
    }
    newly_targeted_bulk = set()
    target_changes_by_month = {}

    upload_change_logs = []
    saved_count = 0

    for idx, row in df.iterrows():
        sku = str(row.get("sku") or "").strip().upper()
        month = str(row.get("month") or "").strip()
        rev_raw = str(row.get("revision") or row.get("rev") or "0").strip()

        if not sku or not month:
            continue

        if sku.startswith(("SAMPLE", "EXAMPLE")):
            continue

        rev_val = int(float(rev_raw)) if rev_raw and rev_raw.lower() != "nan" else 0
        asp = asp_map.get(sku, 0)
        row_had_value = False

        for ch in HERO_CHANNELS:
            ch_lower = ch.lower()

            raw_sales = str(
                row.get(f"{ch_lower}_sales") or row.get(ch_lower) or ""
            ).strip()
            raw_inv = str(row.get(f"{ch_lower}_inventory") or "").strip()
            raw_priority = (
                str(row.get(f"{ch_lower}_priority") or "NORMAL").strip().upper()
            )
            raw_asp = str(row.get(f"{ch_lower}_asp") or "").strip()
            raw_ready_date = str(
                row.get(f"{ch_lower}_ready_date")
                or row.get(f"{ch_lower}_ready_dates")
                or row.get(f"{ch_lower}_readydate")
                or row.get(f"{ch_lower}_ready_by_date")
                or ""
            ).strip()

            if (
                (not raw_sales or raw_sales.lower() == "nan")
                and (not raw_inv or raw_inv.lower() == "nan")
                and (not raw_ready_date or raw_ready_date.lower() == "nan")
                and (not raw_asp or raw_asp.lower() == "nan")
            ):
                continue

            sqty = _floor_int_qty(raw_sales)
            iqty = _floor_int_qty(raw_inv)
            ch_asp = 0.0
            if raw_asp and raw_asp.lower() != "nan":
                try:
                    ch_asp = float(raw_asp)
                except ValueError:
                    ch_asp = 0.0
            if ch_asp <= 0:
                ch_asp = float(asp_map.get(sku, 0))

            row_had_value = True

            valid_priority = "NORMAL"
            if raw_priority in ["DIAMOND", "HERO", "NORMAL"]:
                valid_priority = raw_priority

            hero_payload.append(
                {
                    "sku": sku,
                    "channel_name": ch,
                    "month": month,
                    "revision": rev_val,
                    "sales_qty": sqty,
                    "inventory_qty": iqty,
                    "priority": valid_priority,
                    "asp": ch_asp,
                }
            )

            if raw_ready_date and raw_ready_date.lower() != "nan":
                parsed_rds = _parse_all_ready_dates(raw_ready_date)
                if parsed_rds:
                    ready_date_payload.append(
                        {
                            "sku": sku,
                            "channel_name": ch,
                            "month": month,
                            "revision": rev_val,
                            "ready_dates": parsed_rds,
                            "qty": iqty or sqty,
                        }
                    )

            if sqty > 0:
                mtd_payload.append(
                    {
                        "sku": sku,
                        "channel_name": ch,
                        "month": month,
                        "qty_mtd": 0.0,
                        "sale_amount_mtd": 0.0,
                        "target_qty": sqty,
                        "target_amount": round(sqty * ch_asp, 2),
                    }
                )

            # Change logging for upload with cross-revision baseline & zero-qty filtering
            old_target = existing_target_map.get((month, rev_val, sku, ch))
            old_rd = existing_rd_map.get((month, rev_val, sku, ch))
            if not old_target and rev_val > 0:
                old_target = existing_target_map.get((month, rev_val - 1, sku, ch))
                old_rd = existing_rd_map.get((month, rev_val - 1, sku, ch))

            old_sqty = float(old_target.sales_qty or 0) if old_target else 0.0
            old_iqty = float(old_target.inventory_qty or 0) if old_target else 0.0
            old_asp = float(old_target.asp or 0) if old_target else 0.0
            old_p = (
                (
                    old_target.priority.name
                    if hasattr(old_target.priority, "name")
                    else str(old_target.priority or "NORMAL")
                )
                if old_target and old_target.priority
                else "NORMAL"
            )
            old_rd_str = old_rd.strftime("%d-%m-%Y") if old_rd else None

            has_old_qty = old_sqty > 0 or old_iqty > 0
            has_new_qty = sqty > 0 or iqty > 0

            # Track allocation-relevant movement for this SKU / channel.
            if iqty != old_iqty:
                target_changes_by_month.setdefault(month, []).append(
                    {
                        "sku": sku,
                        "channel": ch,
                        "old_qty": old_iqty,
                        "new_qty": iqty,
                    }
                )
            if iqty > 0 and sku not in previously_targeted_bulk:
                newly_targeted_bulk.add(sku)

            # RULE: If neither old nor new has quantity, SKIP logging entirely!
            if not has_old_qty and not has_new_qty:
                pass
            elif not has_old_qty and has_new_qty:
                upload_change_logs.append(
                    HeroSKUTargetChangeLog(
                        month=month,
                        revision=rev_val,
                        sku=sku,
                        channel_name=ch,
                        action="ADDED",
                        field_name="target",
                        old_value="No target",
                        new_value=f"Sales: {sqty:g}, Inv: {iqty:g}, ASP: ₹{ch_asp:g}, Priority: {valid_priority}"
                        + (
                            f", Ready: {raw_ready_date}"
                            if raw_ready_date and raw_ready_date.lower() != "nan"
                            else ""
                        ),
                        source="BULK_UPLOAD",
                        changed_by=user_id,
                        changed_by_name=user_name,
                    )
                )
            else:
                if (
                    raw_sales
                    and raw_sales.lower() != "nan"
                    and round(old_sqty, 2) != round(sqty, 2)
                ):
                    upload_change_logs.append(
                        HeroSKUTargetChangeLog(
                            month=month,
                            revision=rev_val,
                            sku=sku,
                            channel_name=ch,
                            action="UPDATED",
                            field_name="sales_qty",
                            old_value=f"{old_sqty:g}",
                            new_value=f"{sqty:g}",
                            source="BULK_UPLOAD",
                            changed_by=user_id,
                            changed_by_name=user_name,
                        )
                    )
                if (
                    raw_inv
                    and raw_inv.lower() != "nan"
                    and round(old_iqty, 2) != round(iqty, 2)
                ):
                    upload_change_logs.append(
                        HeroSKUTargetChangeLog(
                            month=month,
                            revision=rev_val,
                            sku=sku,
                            channel_name=ch,
                            action="UPDATED",
                            field_name="inventory_qty",
                            old_value=f"{old_iqty:g}",
                            new_value=f"{iqty:g}",
                            source="BULK_UPLOAD",
                            changed_by=user_id,
                            changed_by_name=user_name,
                        )
                    )
                if (
                    has_new_qty
                    and raw_asp
                    and raw_asp.lower() != "nan"
                    and round(old_asp, 2) != round(ch_asp, 2)
                    and (old_asp > 0 or ch_asp > 0)
                ):
                    upload_change_logs.append(
                        HeroSKUTargetChangeLog(
                            month=month,
                            revision=rev_val,
                            sku=sku,
                            channel_name=ch,
                            action="UPDATED",
                            field_name="asp",
                            old_value=f"₹{old_asp:g}",
                            new_value=f"₹{ch_asp:g}",
                            source="BULK_UPLOAD",
                            changed_by=user_id,
                            changed_by_name=user_name,
                        )
                    )
                if (
                    has_new_qty
                    and raw_priority
                    and old_p.upper() != valid_priority.upper()
                ):
                    upload_change_logs.append(
                        HeroSKUTargetChangeLog(
                            month=month,
                            revision=rev_val,
                            sku=sku,
                            channel_name=ch,
                            action="UPDATED",
                            field_name="priority",
                            old_value=old_p,
                            new_value=valid_priority,
                            source="BULK_UPLOAD",
                            changed_by=user_id,
                            changed_by_name=user_name,
                        )
                    )
                if (
                    has_new_qty
                    and raw_ready_date
                    and raw_ready_date.lower() != "nan"
                    and raw_ready_date != old_rd_str
                ):
                    upload_change_logs.append(
                        HeroSKUTargetChangeLog(
                            month=month,
                            revision=rev_val,
                            sku=sku,
                            channel_name=ch,
                            action="UPDATED",
                            field_name="ready_by_date",
                            old_value=old_rd_str or "None",
                            new_value=raw_ready_date,
                            source="BULK_UPLOAD",
                            changed_by=user_id,
                            changed_by_name=user_name,
                        )
                    )

        if row_had_value:
            saved_count += 1

    # ── Phase 3: Batch upsert inside single transaction ──────────────────────
    try:
        _bulk_upsert_hero(hero_payload)
        _bulk_upsert_ready_dates(ready_date_payload)
        _bulk_upsert_mtd(mtd_payload)
        if upload_change_logs:
            db.session.add_all(upload_change_logs)

        # Same allocation follow-through as a manual save: open buckets for
        # first-time targeted SKUs, then bring existing virtual allocations in
        # step, one month at a time.
        seed_allocation_bucket_for_new_skus(newly_targeted_bulk)
        allocation_notes = []
        for chg_month in sorted(target_changes_by_month):
            allocation_notes.extend(
                reconcile_allocations_for_target_change(
                    chg_month, target_changes_by_month[chg_month]
                )
            )

        db.session.commit()
        cache.clear()
        return APIResponse.respond(
            {
                "message": f"Bulk upload successful: {saved_count} rows saved.",
                "saved": saved_count,
                "allocation_notes": allocation_notes,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": f"Database commit failed: {str(e)}"}, 500)


# ── GET /hero/planning ────────────────────────────────────────────────────────

from sqlalchemy import func, String, cast
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.pr import PR
from core.models.procurement.mr import MR
from core.models.product.product import ProductProcurementType, ProcurementType


@hero_planner_bp.route("/planning", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_planning(user_id, user_role):
    """
    Return live hero sku planning data without plan locking or snapshot comparisons.
    Automatically fetches all current and future months that have targets at their highest revisions.
    Query param `months`: optional comma-separated list of YYYY-MM
    Query param `skus`: optional comma-separated list of SKUs to filter
    """
    import copy
    import math
    from datetime import datetime, timedelta, date

    _prefetch_all_products_and_bom()

    curr_month_str = _current_month()

    # Find highest revision for each current and future month
    subq = (
        db.session.query(
            HeroSKUTarget.month.label("sub_month"),
            func.max(HeroSKUTarget.revision).label("max_rev"),
        )
        .filter(HeroSKUTarget.month >= curr_month_str)
        .group_by(HeroSKUTarget.month)
        .subquery()
    )

    active_months_query = (
        db.session.query(subq.c.sub_month).order_by(subq.c.sub_month.asc()).all()
    )
    all_target_months = [r[0] for r in active_months_query if r[0]]

    months_param = request.args.get("months")
    if months_param:
        selected_months = [m.strip() for m in months_param.split(",") if m.strip()]
    else:
        selected_months = all_target_months

    if not selected_months:
        selected_months = [curr_month_str]

    skus_param = request.args.get("skus")
    filter_skus = (
        [s.strip() for s in skus_param.split(",") if s.strip()] if skus_param else None
    )

    # 1. Fetch total targets for selected months at max revision
    selected_targets_query = (
        db.session.query(
            HeroSKUTarget.sku,
            HeroSKUTarget.month,
            func.sum(HeroSKUTarget.inventory_qty).label("target_qty"),
            func.array_agg(HeroSKUTarget.priority).label("priorities"),
        )
        .join(
            subq,
            (HeroSKUTarget.month == subq.c.sub_month)
            & (HeroSKUTarget.revision == subq.c.max_rev),
        )
        .filter(HeroSKUTarget.month.in_(selected_months))
    )
    if filter_skus:
        selected_targets_query = selected_targets_query.filter(
            HeroSKUTarget.sku.in_(filter_skus)
        )
    selected_targets_query = selected_targets_query.group_by(
        HeroSKUTarget.sku, HeroSKUTarget.month
    ).all()

    def _max_priority(p1, p2):
        order = {"DIAMOND": 3, "HERO": 2, "NORMAL": 1}
        return p1 if order.get(p1, 1) > order.get(p2, 1) else p2

    def _extract_max_priority(p_list):
        if not p_list:
            return "NORMAL"
        names = [
            p.name if hasattr(p, "name") else str(p).replace("HeroSKUPriorityEnum.", "")
            for p in p_list
            if p
        ]
        if "DIAMOND" in names:
            return "DIAMOND"
        if "HERO" in names:
            return "HERO"
        return "NORMAL"

    raw_targets = {}
    raw_priorities = {}
    for r in selected_targets_query:
        raw_targets.setdefault(r.sku, {})[r.month] = float(r.target_qty or 0)
        raw_priorities[r.sku] = _max_priority(
            raw_priorities.get(r.sku, "NORMAL"), _extract_max_priority(r.priorities)
        )

    if not raw_targets:
        return APIResponse.respond(
            {
                "months": selected_months,
                "procured": [],
                "inhouse": [],
                "raw_materials_catalog": {},
                "bundle_rm_targets": {},
                "warnings": [],
            },
            200,
        )

    _prefetch_all_products(extra_skus=set(raw_targets.keys()))

    # 2. Fetch direct allocations from HeroSKUAllocationLog for selected_months
    from core.models.planner.hero_sku_targets import (
        HeroSKUAllocationLog,
        HeroAllocationBucket,
        HeroSKUReadyDate,
    )

    alloc_rows = (
        db.session.query(
            HeroSKUAllocationLog.sku,
            HeroSKUAllocationLog.month,
            func.sum(HeroSKUAllocationLog.allocated_qty).label("alloc_qty"),
        )
        .filter(HeroSKUAllocationLog.month.in_(selected_months))
        .group_by(HeroSKUAllocationLog.sku, HeroSKUAllocationLog.month)
        .all()
    )
    direct_alloc_by_sku_month = {}
    for r in alloc_rows:
        direct_alloc_by_sku_month.setdefault(r.sku, {})[r.month] = float(
            r.alloc_qty or 0
        )

    # 3. Fetch unallocated bucket balance & opening snapshots
    from core.models.planner.hero_sku_targets import HeroMonthlySnapshot

    unalloc_rows = db.session.query(
        HeroAllocationBucket.sku, HeroAllocationBucket.unallocated_qty
    ).all()
    direct_unalloc_map = {r.sku: float(r.unallocated_qty or 0) for r in unalloc_rows}

    base_month = min(selected_months)
    snapshot_rows = (
        db.session.query(HeroMonthlySnapshot.sku, HeroMonthlySnapshot.captured_stock)
        .filter(HeroMonthlySnapshot.month == base_month)
        .all()
    )
    snapshot_map = {r.sku: float(r.captured_stock or 0) for r in snapshot_rows}

    # 4. Ready dates lookup for selected_months
    rd_query = (
        db.session.query(
            HeroSKUReadyDate.sku,
            HeroSKUReadyDate.month,
            HeroSKUReadyDate.ready_by_date,
        )
        .filter(HeroSKUReadyDate.month.in_(selected_months))
        .all()
    )
    ready_date_map = {}
    for r_sku, r_month, r_date in rd_query:
        if r_date:
            ready_date_map.setdefault(r_sku, {})
            if (
                r_month not in ready_date_map[r_sku]
                or r_date < ready_date_map[r_sku][r_month]
            ):
                ready_date_map[r_sku][r_month] = r_date

    # 4.5 Target Change Logs lookup for selected_months (inventory_qty changes)
    from core.models.planner.hero_sku_targets import HeroSKUTargetChangeLog

    target_change_logs = (
        db.session.query(
            HeroSKUTargetChangeLog.sku,
            HeroSKUTargetChangeLog.action,
            HeroSKUTargetChangeLog.field_name,
            HeroSKUTargetChangeLog.old_value,
            HeroSKUTargetChangeLog.new_value,
        )
        .filter(HeroSKUTargetChangeLog.month.in_(selected_months))
        .filter(
            (HeroSKUTargetChangeLog.field_name == "inventory_qty")
            | (HeroSKUTargetChangeLog.action.in_(["ADDED", "REMOVED"]))
        )
        .all()
    )

    sku_delta_map = {}
    sku_change_count_map = {}
    import re

    for cl in target_change_logs:
        sku_k = cl.sku
        sku_change_count_map[sku_k] = sku_change_count_map.get(sku_k, 0) + 1
        d = 0.0
        if cl.action == "UPDATED" and cl.field_name == "inventory_qty":
            try:
                d = float(cl.new_value or 0) - float(cl.old_value or 0)
            except (ValueError, TypeError):
                d = 0.0
        elif cl.action == "ADDED":
            m_match = re.search(r"Inv:\s*([0-9.]+)", str(cl.new_value or ""))
            if m_match:
                try:
                    d = float(m_match.group(1))
                except (ValueError, TypeError):
                    d = 0.0
            else:
                try:
                    d = float(cl.new_value or 0)
                except (ValueError, TypeError):
                    d = 0.0
        elif cl.action == "REMOVED":
            m_match = re.search(r"Inv:\s*([0-9.]+)", str(cl.old_value or ""))
            if m_match:
                try:
                    d = -float(m_match.group(1))
                except (ValueError, TypeError):
                    d = 0.0
            else:
                try:
                    d = -float(cl.old_value or 0)
                except (ValueError, TypeError):
                    d = 0.0

        sku_delta_map[sku_k] = round(sku_delta_map.get(sku_k, 0.0) + d, 2)

    # 5. Explode bundles into components (same logic as bundle-skus page)
    resolved_items = {}
    bundle_rm_demand = {}
    bundle_rm_sku_by_id = {}
    component_ready_date_map = copy.deepcopy(ready_date_map)
    component_parent_asm_lt_map = {}

    def _propagate_ready_date_and_asm_lt(
        parent_id, m, p_date, parent_asm_lt, date_map, asm_map
    ):
        comps = _get_direct_components_optimized(parent_id, "")
        for c in comps:
            c_prod = _get_product_by_id(c["component_id"])
            if not c_prod:
                continue
            date_map.setdefault(c_prod.sku, {})
            if p_date:
                existing = date_map[c_prod.sku].get(m)
                if existing is None or p_date < existing:
                    date_map[c_prod.sku][m] = p_date
            if parent_asm_lt > 0:
                asm_map.setdefault(c_prod.sku, {})
                existing_asm = asm_map[c_prod.sku].get(m, 0)
                if parent_asm_lt > existing_asm:
                    asm_map[c_prod.sku][m] = parent_asm_lt
            if c_prod.type not in (TypeEnum.raw_material,):
                _propagate_ready_date_and_asm_lt(
                    c_prod.id,
                    m,
                    date_map[c_prod.sku].get(m),
                    asm_map.get(c_prod.sku, {}).get(m, 0),
                    date_map,
                    asm_map,
                )

    for sku, month_targets in raw_targets.items():
        total_sku_target = sum(month_targets.values())
        if total_sku_target <= 0:
            continue
        prod = _get_product_by_sku(sku)
        if not prod:
            continue

        alloc_per_month = direct_alloc_by_sku_month.get(sku, {})
        unalloc_balance = direct_unalloc_map.get(sku, 0.0)

        if prod.is_bundle:
            for m, tgt in month_targets.items():
                if tgt > 0:
                    b_date = ready_date_map.get(sku, {}).get(m)
                    bundle_asm_lt = (tgt / 1000.0) * 8.0
                    _propagate_ready_date_and_asm_lt(
                        prod.id,
                        m,
                        b_date,
                        bundle_asm_lt,
                        component_ready_date_map,
                        component_parent_asm_lt_map,
                    )

            comps = _get_direct_components_optimized(prod.id, prod.sku)
            for comp in comps:
                c_prod = _get_product_by_id(comp["component_id"])
                if not c_prod:
                    continue
                bom_qty = float(comp["qty_per_unit"] or 1.0)
                if bom_qty <= 0:
                    continue

                if c_prod.type == TypeEnum.raw_material:
                    total_eff = total_sku_target * bom_qty
                    bundle_rm_demand[c_prod.id] = (
                        bundle_rm_demand.get(c_prod.id, 0.0) + total_eff
                    )
                    bundle_rm_sku_by_id[c_prod.id] = c_prod.sku
                else:
                    if c_prod.sku not in resolved_items:
                        resolved_items[c_prod.sku] = {
                            "sku": c_prod.sku,
                            "product_id": c_prod.id,
                            "name": c_prod.name,
                            "image_url": safe_image_url(c_prod.image_url),
                            "moq": c_prod.moq or 0,
                            "month_targets": {},
                            "total_target": 0.0,
                            "allocated_by_month": {},
                            "total_allocated": 0.0,
                            "unallocated_qty": 0.0,
                            "priority": "NORMAL",
                            "breakdown": [],
                            "target_breakdown": [],
                            "allocated_breakdown": [],
                            "unallocated_breakdown": [],
                            "inherited_delta": 0.0,
                            "inherited_change_count": 0,
                            "parent_bundle_skus": [],
                        }
                    entry = resolved_items[c_prod.sku]
                    entry["priority"] = _max_priority(
                        entry["priority"], raw_priorities.get(sku, "NORMAL")
                    )

                    # Inherit delta & change logs from parent bundle
                    b_delta = sku_delta_map.get(sku, 0.0)
                    b_changes = sku_change_count_map.get(sku, 0)
                    if b_changes > 0 or abs(b_delta) > 0.001:
                        entry["inherited_delta"] = round(
                            entry.get("inherited_delta", 0.0) + (b_delta * bom_qty), 2
                        )
                        entry["inherited_change_count"] = (
                            entry.get("inherited_change_count", 0) + b_changes
                        )
                    if sku not in entry.get("parent_bundle_skus", []):
                        entry.setdefault("parent_bundle_skus", []).append(sku)

                    for m, tgt in month_targets.items():
                        if tgt > 0:
                            comp_tgt = tgt * bom_qty
                            entry["month_targets"][m] = (
                                entry["month_targets"].get(m, 0.0) + comp_tgt
                            )
                            entry["total_target"] += comp_tgt

                    for m, a_qty in alloc_per_month.items():
                        if a_qty > 0:
                            comp_alloc = a_qty * bom_qty
                            entry["allocated_by_month"][m] = (
                                entry["allocated_by_month"].get(m, 0.0) + comp_alloc
                            )
                            entry["total_allocated"] += comp_alloc

                    if unalloc_balance > 0:
                        entry["unallocated_qty"] += unalloc_balance * bom_qty

                    # Detailed Derivation Breakdowns
                    comp_by_month = {
                        m: round(tgt * bom_qty, 2)
                        for m, tgt in month_targets.items()
                        if tgt > 0
                    }
                    bundle_by_month = {
                        m: round(tgt, 2) for m, tgt in month_targets.items() if tgt > 0
                    }
                    entry.setdefault("target_breakdown", []).append(
                        {
                            "bundle_sku": sku,
                            "bundle_name": prod.name,
                            "bom_qty": bom_qty,
                            "bundle_target": total_sku_target,
                            "component_total": round(total_sku_target * bom_qty, 2),
                            "by_month": comp_by_month,
                            "bundle_by_month": bundle_by_month,
                        }
                    )
                    entry["breakdown"] = entry["target_breakdown"]

                    bundle_alloc_sum = sum(alloc_per_month.values())
                    if bundle_alloc_sum > 0:
                        comp_alloc_month = {
                            m: round(a_q * bom_qty, 2)
                            for m, a_q in alloc_per_month.items()
                            if a_q > 0
                        }
                        bundle_alloc_month = {
                            m: round(a_q, 2)
                            for m, a_q in alloc_per_month.items()
                            if a_q > 0
                        }
                        entry.setdefault("allocated_breakdown", []).append(
                            {
                                "bundle_sku": sku,
                                "bundle_name": prod.name,
                                "bom_qty": bom_qty,
                                "bundle_qty": round(bundle_alloc_sum, 2),
                                "component_total": round(bundle_alloc_sum * bom_qty, 2),
                                "by_month": comp_alloc_month,
                                "bundle_by_month": bundle_alloc_month,
                            }
                        )

                    if unalloc_balance > 0:
                        entry.setdefault("unallocated_breakdown", []).append(
                            {
                                "bundle_sku": sku,
                                "bundle_name": prod.name,
                                "bom_qty": bom_qty,
                                "bundle_qty": round(unalloc_balance, 2),
                                "component_total": round(unalloc_balance * bom_qty, 2),
                            }
                        )
        else:
            if sku not in resolved_items:
                resolved_items[sku] = {
                    "sku": sku,
                    "product_id": prod.id,
                    "name": prod.name,
                    "image_url": safe_image_url(prod.image_url),
                    "moq": prod.moq or 0,
                    "month_targets": {},
                    "total_target": 0.0,
                    "allocated_by_month": {},
                    "total_allocated": 0.0,
                    "unallocated_qty": unalloc_balance,
                    "priority": raw_priorities.get(sku, "NORMAL"),
                    "breakdown": [],
                    "target_breakdown": [],
                    "allocated_breakdown": [],
                    "unallocated_breakdown": [],
                    "inherited_delta": 0.0,
                    "inherited_change_count": 0,
                    "parent_bundle_skus": [],
                }
            entry = resolved_items[sku]
            entry["priority"] = _max_priority(
                entry["priority"], raw_priorities.get(sku, "NORMAL")
            )
            for m, tgt in month_targets.items():
                if tgt > 0:
                    entry["month_targets"][m] = entry["month_targets"].get(m, 0.0) + tgt
                    entry["total_target"] += tgt
            for m, a_qty in alloc_per_month.items():
                if a_qty > 0:
                    entry["allocated_by_month"][m] = (
                        entry["allocated_by_month"].get(m, 0.0) + a_qty
                    )
                    entry["total_allocated"] += a_qty

            entry.setdefault("target_breakdown", []).append(
                {
                    "bundle_sku": sku,
                    "bundle_name": prod.name,
                    "bom_qty": 1.0,
                    "bundle_target": total_sku_target,
                    "component_total": total_sku_target,
                    "by_month": {m: tgt for m, tgt in month_targets.items() if tgt > 0},
                    "bundle_by_month": {
                        m: tgt for m, tgt in month_targets.items() if tgt > 0
                    },
                }
            )
            entry["breakdown"] = entry["target_breakdown"]

            standalone_alloc_sum = sum(alloc_per_month.values())
            if standalone_alloc_sum > 0:
                entry.setdefault("allocated_breakdown", []).append(
                    {
                        "bundle_sku": sku,
                        "bundle_name": prod.name,
                        "bom_qty": 1.0,
                        "bundle_qty": round(standalone_alloc_sum, 2),
                        "component_total": round(standalone_alloc_sum, 2),
                        "by_month": {
                            m: a_q for m, a_q in alloc_per_month.items() if a_q > 0
                        },
                        "bundle_by_month": {
                            m: a_q for m, a_q in alloc_per_month.items() if a_q > 0
                        },
                    }
                )

            if unalloc_balance > 0:
                entry.setdefault("unallocated_breakdown", []).append(
                    {
                        "bundle_sku": sku,
                        "bundle_name": prod.name,
                        "bom_qty": 1.0,
                        "bundle_qty": round(unalloc_balance, 2),
                        "component_total": round(unalloc_balance, 2),
                    }
                )

    all_resolved_skus = list(resolved_items.keys())
    product_map = {}
    missing_resolved_skus = []
    for s in all_resolved_skus:
        p = _get_product_by_sku(s)
        if p:
            product_map[s] = p
        else:
            missing_resolved_skus.append(s)

    if missing_resolved_skus:
        extra_prods = Product.query.filter(Product.sku.in_(missing_resolved_skus)).all()
        for p in extra_prods:
            product_map[p.sku] = p
            if has_request_context():
                g.product_cache_by_sku[p.sku] = p
                g.product_cache_by_id[p.id] = p

    product_id_to_sku = {p.id: p.sku for p in product_map.values()}
    product_ids = list(product_id_to_sku.keys())

    # Batch-fetch godown stock across Gujarat, Manufacturing Unit Ahmedabad, and Assembly Unit Ahmedabad
    godown_stock_by_pid, godown_breakdown_by_pid = (
        _fetch_positive_godown_stock_by_product_ids(product_ids)
    )
    if has_request_context():
        g._godown_stock_cache = copy.copy(godown_stock_by_pid)

    # 6. Fetch procurement types
    from core.models.product.product import ProductProcurementType, ProcurementType

    proc_types = (
        db.session.query(ProductProcurementType.product_id, ProcurementType.name)
        .join(
            ProcurementType,
            ProductProcurementType.procurement_type_id == ProcurementType.id,
        )
        .filter(ProductProcurementType.product_id.in_(product_ids))
        .all()
    )
    sku_proc_types = {}
    for pt in proc_types:
        s = product_id_to_sku.get(pt.product_id)
        if s:
            sku_proc_types.setdefault(s, []).append(pt.name)

    # 7. Committed Pipeline: Open POs
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder

    open_po_query = (
        db.session.query(
            OpenPurchaseOrder.item_name,
            func.sum(OpenPurchaseOrder.balance_quantity).label("open_po_qty"),
            func.array_agg(OpenPurchaseOrder.order_number).label("po_numbers"),
        )
        .filter(OpenPurchaseOrder.item_name.in_(all_resolved_skus))
        .filter(OpenPurchaseOrder.is_open == True)
        .group_by(OpenPurchaseOrder.item_name)
        .all()
    )
    open_po_map = {
        r.item_name: {
            "qty": float(r.open_po_qty or 0),
            "numbers": list(set([str(n) for n in (r.po_numbers or []) if n])),
        }
        for r in open_po_query
    }

    # 8. Committed Pipeline: Pending PRs
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.mr import MR
    from core.models.procurement.pr import PR

    pr_pending_query = (
        db.session.query(
            SkuPRBifurcation.skuid,
            func.sum(SkuPRBifurcation.qty).label("pr_pending_qty"),
            func.array_agg(SkuPRBifurcation.prid).label("pr_ids"),
        )
        .outerjoin(MR, SkuPRBifurcation.mrid == MR.id)
        .join(PR, SkuPRBifurcation.prid == PR.id)
        .filter(SkuPRBifurcation.skuid.in_(product_ids))
        .filter((SkuPRBifurcation.mrid == None) | (MR.po_drive_id == None))
        .filter(PR.is_new == True)
        .group_by(SkuPRBifurcation.skuid)
        .all()
    )
    pr_pending_map = {
        product_id_to_sku[r.skuid]: {
            "qty": float(r.pr_pending_qty or 0),
            "ids": list(set([int(pid) for pid in (r.pr_ids or []) if pid])),
        }
        for r in pr_pending_query
        if r.skuid in product_id_to_sku
    }

    # 9. Committed Pipeline: Open Production Tickets
    from core.models.Project.Ticket import Ticket
    from core.models.Project.Ticket_sku import TicketSku

    open_tickets_query = (
        db.session.query(
            TicketSku.sku_id,
            func.sum(TicketSku.qty).label("requested_qty"),
            func.sum(TicketSku.completion_qty).label("completion_qty"),
            func.array_agg(Ticket.project_id).label("ticket_ids"),
        )
        .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
        .filter(Ticket.ticket_type == "Inventory")
        .filter(Ticket.assigned_department == "Production")
        .filter(Ticket.status != "Completed")
        .filter(Ticket.status != "Cancelled")
        .filter(TicketSku.sku_id.in_(product_ids))
        .group_by(TicketSku.sku_id)
        .all()
    )
    open_tickets_map = {
        product_id_to_sku[r.sku_id]: {
            "requested_qty": float(r.requested_qty or 0),
            "completion_qty": float(r.completion_qty or 0),
            "pending_qty": max(
                0.0, float(r.requested_qty or 0) - float(r.completion_qty or 0)
            ),
            "ids": list(set([int(tid) for tid in (r.ticket_ids or []) if tid])),
        }
        for r in open_tickets_query
        if r.sku_id in product_id_to_sku
    }

    # 10. Lead times setup
    today = datetime.now().date()
    rm_lead_time_map = {
        sku: int(prod.vendor_lead_time or 14) for sku, prod in product_map.items()
    }

    subtree_lead_time_memo = {}

    def _compute_subtree_lead_time(prod_id, qty, visited=None):
        memo_key = (prod_id, qty)
        if visited is None:
            if memo_key in subtree_lead_time_memo:
                return subtree_lead_time_memo[memo_key]
            visited = set()
        if prod_id in visited:
            return 0.0
        visited.add(prod_id)
        c_prod = _get_product_by_id(prod_id)
        if not c_prod:
            return 0.0
        comps = _get_direct_components_optimized(prod_id, "")
        if not comps:
            if c_prod.type == TypeEnum.raw_material:
                return float(
                    rm_lead_time_map.get(
                        c_prod.sku,
                        float(getattr(c_prod, "vendor_lead_time", 14.0) or 14.0),
                    )
                )
            return 0.0
        max_child_lt = 0.0
        for c in comps:
            child_qty = qty * (c["qty_per_unit"] or 1.0)
            child_lt = _compute_subtree_lead_time(
                c["component_id"], child_qty, visited.copy()
            )
            if child_lt > max_child_lt:
                max_child_lt = child_lt
        prod_time_days = float(c_prod.vendor_lead_time or 14.0)
        res = max_child_lt + prod_time_days
        subtree_lead_time_memo[memo_key] = res
        return res

    procured_list = []
    inhouse_list = []

    for sku, item_data in resolved_items.items():
        p = product_map.get(sku)
        if not p:
            continue

        p_types = sku_proc_types.get(sku, ["Procured"])
        is_inhouse = any(t.lower() == "in-house" for t in p_types)

        po_data = open_po_map.get(sku, {"qty": 0.0, "numbers": []})
        pr_data = pr_pending_map.get(sku, {"qty": 0.0, "ids": []})
        t_data = open_tickets_map.get(
            sku,
            {
                "requested_qty": 0.0,
                "completion_qty": 0.0,
                "pending_qty": 0.0,
                "ids": [],
            },
        )

        if is_inhouse:
            committed_qty = t_data["pending_qty"]
        else:
            committed_qty = po_data["qty"] + pr_data["qty"]

        total_target = item_data["total_target"]
        allocated_qty = item_data["total_allocated"]
        unallocated_qty = item_data["unallocated_qty"]

        # Incorporate component's own physical warehouse stock into unallocated pool
        if sku in snapshot_map:
            own_stock = snapshot_map[sku]
        else:
            if p.type == TypeEnum.finished_goods:
                own_stock = float(p.available_stock or 0.0)
            else:
                own_stock = float(godown_stock_by_pid.get(p.id, 0.0))

        if own_stock > 0 and item_data.get("parent_bundle_skus"):
            unallocated_qty = round(unallocated_qty + own_stock, 2)
            item_data["unallocated_qty"] = unallocated_qty
            bd = godown_breakdown_by_pid.get(p.id, {})
            bd_text = []
            if bd.get("gujarat", 0) > 0:
                bd_text.append(f"Gujarat: {int(bd['gujarat']):,}")
            if bd.get("manufacturing", 0) > 0:
                bd_text.append(f"Mfg Unit: {int(bd['manufacturing']):,}")
            if bd.get("assembly", 0) > 0:
                bd_text.append(f"Assembly Unit: {int(bd['assembly']):,}")
            loc_str = (
                f"Godowns ({', '.join(bd_text)})" if bd_text else "Warehouse Godowns"
            )

            item_data.setdefault("unallocated_breakdown", []).insert(
                0,
                {
                    "bundle_sku": "Godown Stock",
                    "bundle_name": loc_str,
                    "bom_qty": 1.0,
                    "bundle_qty": round(own_stock, 2),
                    "component_total": round(own_stock, 2),
                    "godown_breakdown": bd,
                },
            )

        # Shortage = max(0, Target - Allocated - Unallocated - Committed)
        shortage_qty = max(
            0.0,
            round(total_target - allocated_qty - unallocated_qty - committed_qty, 2),
        )

        # Scheduling & Lead time
        parent_asm_lt = max(
            [
                component_parent_asm_lt_map.get(sku, {}).get(m, 0.0)
                for m in selected_months
            ]
            or [0.0]
        )
        if is_inhouse:
            subtree_lt = _compute_subtree_lead_time(
                p.id, shortage_qty if shortage_qty > 0 else 100.0
            )
            tot_lt = math.ceil(subtree_lt + parent_asm_lt + 3.0)
        else:
            v_lt = float(p.vendor_lead_time or 14.0)
            tot_lt = math.ceil(v_lt + parent_asm_lt + 3.0)

        # Earliest ready date
        sku_dates = [
            component_ready_date_map.get(sku, {}).get(m)
            for m in selected_months
            if component_ready_date_map.get(sku, {}).get(m)
        ]
        if sku_dates:
            earliest_rd = min(sku_dates)
        else:
            first_m = selected_months[0]
            try:
                y, m_num = map(int, first_m.split("-"))
                earliest_rd = datetime(y, m_num, 1).date()
            except Exception:
                earliest_rd = today

        tot_lt = max(0, min(tot_lt, 3650))
        try:
            rec_start = earliest_rd - timedelta(days=tot_lt)
        except (OverflowError, ValueError):
            rec_start = date(1, 1, 1)

        delayed_days = (
            max(0, (today - rec_start).days)
            if today > rec_start and shortage_qty > 0
            else 0
        )

        if shortage_qty <= 0:
            status_code = "HOLD"
            status_text = "Hold (Fully Covered)"
        elif today > rec_start:
            status_code = "DELAYED"
            status_text = (
                f"Delayed by {delayed_days}d (Start was {rec_start.strftime('%d %b')})"
            )
        else:
            status_code = "PRODUCE_NOW" if is_inhouse else "PROCURE_NOW"
            status_text = "Produce Now" if is_inhouse else "Procure Now"

        row = {
            "product_id": p.id,
            "sku": sku,
            "name": p.name,
            "image_url": safe_image_url(p.image_url),
            "moq": p.moq or 0,
            "priority": item_data["priority"],
            "procurement_types": p_types,
            "is_inhouse": is_inhouse,
            "total_target": round(total_target, 2),
            "month_targets": item_data["month_targets"],
            "allocated_qty": round(allocated_qty, 2),
            "allocated_by_month": item_data["allocated_by_month"],
            "allocated_months": item_data["allocated_by_month"],
            "unallocated_qty": round(unallocated_qty, 2),
            "committed_qty": round(committed_qty, 2),
            "live_stock": round(
                (
                    float(p.available_stock or 0.0)
                    if p.type == TypeEnum.finished_goods
                    else float(godown_stock_by_pid.get(p.id, 0.0))
                ),
                2,
            ),
            "godown_breakdown": godown_breakdown_by_pid.get(p.id, {}),
            "vinculum_stock": float(p.available_stock or 0.0),
            "shortage_qty": shortage_qty,
            "net_required": shortage_qty,
            "plan_qty": shortage_qty,
            "ready_by_date": earliest_rd.isoformat() if earliest_rd else None,
            "earliest_ready_by_date": earliest_rd.isoformat() if earliest_rd else None,
            "recommended_start_date": rec_start.isoformat() if rec_start else None,
            "lead_time": tot_lt,
            "total_lead_time": tot_lt,
            "vendor_lead_time": float(p.vendor_lead_time or 0.0),
            "assembly_lead_time": float(parent_asm_lt),
            "buffer_days": 3,
            "status_code": status_code,
            "status_text": status_text,
            "delayed_days": delayed_days,
            "breakdown": item_data.get(
                "target_breakdown", item_data.get("breakdown", [])
            ),
            "target_breakdown": item_data.get("target_breakdown", []),
            "allocated_breakdown": item_data.get("allocated_breakdown", []),
            "unallocated_breakdown": item_data.get("unallocated_breakdown", []),
            "parent_bundle_skus": item_data.get("parent_bundle_skus", []),
            "target_delta": round(
                sku_delta_map.get(sku, 0.0) + item_data.get("inherited_delta", 0.0), 2
            ),
            "has_target_changes": bool(
                (
                    sku_change_count_map.get(sku, 0)
                    + item_data.get("inherited_change_count", 0)
                )
                > 0
                or abs(
                    sku_delta_map.get(sku, 0.0) + item_data.get("inherited_delta", 0.0)
                )
                > 0.001
            ),
            "target_change_count": sku_change_count_map.get(sku, 0)
            + item_data.get("inherited_change_count", 0),
        }

        if is_inhouse:
            row["has_bom"] = len(_get_direct_components_optimized(p.id, sku)) > 0
            row["ticket_requested_qty"] = t_data["requested_qty"]
            row["ticket_completion_qty"] = t_data["completion_qty"]
            row["ticket_pending_qty"] = t_data["pending_qty"]
            row["ticket_ids"] = t_data["ids"]
            inhouse_list.append(row)
        else:
            row["open_po_qty"] = po_data["qty"]
            row["po_numbers"] = po_data["numbers"]
            row["pr_pending_qty"] = pr_data["qty"]
            row["pr_ids"] = pr_data["ids"]
            procured_list.append(row)

    # 11. Resolve Raw Materials for in-house shortages + bundle RM demand
    raw_materials_catalog = {}
    raw_reqs = {}
    if inhouse_list:
        skus_with_shortage = {
            item["sku"]: item["shortage_qty"]
            for item in inhouse_list
            if item.get("shortage_qty", 0) > 0
        }
        if skus_with_shortage:
            raw_reqs = _resolve_raw_materials_optimized(skus_with_shortage)

    for rm_id, qty in bundle_rm_demand.items():
        raw_reqs[rm_id] = raw_reqs.get(rm_id, 0.0) + qty

    if raw_reqs:
        from core.models.purchase_list.purchase_list import (
            PurchaseList,
            PurchaseListItem,
            PurchaseListStatusEnum,
        )
        from core.models.procurement.godown_inventory import GodownInventory

        rm_ids = list(raw_reqs.keys())
        rm_products = []
        missing_rm_ids = []
        for rid in rm_ids:
            p = _get_product_by_id(rid)
            if p:
                rm_products.append(p)
            else:
                missing_rm_ids.append(rid)

        if missing_rm_ids:
            extra_rm = Product.query.filter(Product.id.in_(missing_rm_ids)).all()
            for p in extra_rm:
                rm_products.append(p)
                if has_request_context():
                    g.product_cache_by_id[p.id] = p
                    g.product_cache_by_sku[p.sku] = p

        open_pl_query = (
            db.session.query(
                PurchaseListItem.product_id,
                func.array_agg(PurchaseList.id).label("list_ids"),
                func.sum(PurchaseListItem.requested_qty).label("requested_qty"),
                func.sum(PurchaseListItem.purchased_qty).label("purchased_qty"),
            )
            .join(PurchaseList, PurchaseListItem.purchase_list_id == PurchaseList.id)
            .filter(PurchaseListItem.product_id.in_(rm_ids))
            .filter(PurchaseList.status != PurchaseListStatusEnum.COMPLETED)
            .group_by(PurchaseListItem.product_id)
            .all()
        )
        pl_map = {
            r.product_id: {
                "list_ids": list(set([int(lid) for lid in (r.list_ids or []) if lid])),
                "requested_qty": float(r.requested_qty or 0),
                "purchased_qty": float(r.purchased_qty or 0),
            }
            for r in open_pl_query
        }

        # Batch-fetch Godown Inventory across Gujarat, Manufacturing Unit Ahmedabad, and Assembly Unit Ahmedabad
        rm_godown_stock, rm_godown_breakdown = (
            _fetch_positive_godown_stock_by_product_ids(rm_ids)
        )

        for rm_prod in rm_products:
            pl_data = pl_map.get(
                rm_prod.id,
                {"list_ids": [], "requested_qty": 0.0, "purchased_qty": 0.0},
            )
            # Use snapshot baseline if available, else sum of positive godowns
            if rm_prod.sku in snapshot_map:
                avail_stock = snapshot_map[rm_prod.sku]
            else:
                avail_stock = float(rm_godown_stock.get(rm_prod.id, 0.0))

            rm_in_prod = float(
                rm_godown_breakdown.get(rm_prod.id, {}).get("manufacturing", 0.0)
            )
            total_req = round(raw_reqs.get(rm_prod.id, 0.0), 2)
            pl_pending = max(
                0.0,
                float(pl_data["requested_qty"] or 0)
                - float(pl_data["purchased_qty"] or 0),
            )
            committed_rm = pl_pending
            shortage_rm = max(
                0.0, round(total_req - max(0.0, avail_stock) - committed_rm, 2)
            )

            rm_dates = [
                component_ready_date_map.get(rm_prod.sku, {}).get(m)
                for m in selected_months
                if component_ready_date_map.get(rm_prod.sku, {}).get(m)
            ]
            today = datetime.now().date()
            rm_rd = min(rm_dates) if rm_dates else today
            rm_lt = int(rm_prod.vendor_lead_time or 14)
            rm_start = rm_rd - timedelta(days=rm_lt)
            rm_delayed_days = (
                max(0, (today - rm_start).days)
                if today > rm_start and shortage_rm > 0
                else 0
            )

            if shortage_rm <= 0:
                s_code = "HOLD"
                s_text = "Hold (Fully Covered)"
            elif today > rm_start:
                s_code = "DELAYED"
                s_text = f"Delayed by {rm_delayed_days}d (Start was {rm_start.strftime('%d %b')})"
            else:
                s_code = "PROCURE_NOW"
                s_text = "Procure Now"

            raw_materials_catalog[rm_prod.sku] = {
                "product_id": rm_prod.id,
                "sku": rm_prod.sku,
                "name": rm_prod.name,
                "image_url": safe_image_url(rm_prod.image_url),
                "uom": rm_prod.unit_of_measure,
                "moq": rm_prod.moq or 0,
                "available_stock": avail_stock,
                "in_production_qty": rm_in_prod,
                "godown_breakdown": rm_godown_breakdown.get(rm_prod.id, {}),
                "total_required": total_req,
                "committed_qty": committed_rm,
                "open_pl_qty": committed_rm,
                "purchase_list_pending_qty": committed_rm,
                "shortage_qty": shortage_rm,
                "net_required": shortage_rm,
                "plan_qty": shortage_rm,
                "open_purchase_list_ids": pl_data["list_ids"],
                "purchase_list_requested_qty": pl_data["requested_qty"],
                "purchase_list_purchased_qty": pl_data["purchased_qty"],
                "priority": "NORMAL",
                "ready_by_date": rm_rd.isoformat() if rm_rd else None,
                "earliest_ready_by_date": rm_rd.isoformat() if rm_rd else None,
                "recommended_start_date": rm_start.isoformat() if rm_start else None,
                "lead_time": rm_lt,
                "total_lead_time": rm_lt,
                "vendor_lead_time": rm_lt,
                "status_code": s_code,
                "status_text": s_text,
                "delayed_days": rm_delayed_days,
                "target_delta": sku_delta_map.get(rm_prod.sku, 0.0),
                "has_target_changes": bool(
                    sku_change_count_map.get(rm_prod.sku, 0) > 0
                ),
                "target_change_count": sku_change_count_map.get(rm_prod.sku, 0),
            }

    priority_rank = {"DIAMOND": 0, "HERO": 1, "NORMAL": 2}
    status_rank = {"DELAYED": 0, "PRODUCE_NOW": 1, "PROCURE_NOW": 1, "HOLD": 2}

    procured_list.sort(
        key=lambda x: (
            priority_rank.get(x.get("priority"), 2),
            status_rank.get(x.get("status_code"), 2),
            -x.get("delayed_days", 0),
            -x.get("shortage_qty", 0),
        )
    )
    inhouse_list.sort(
        key=lambda x: (
            priority_rank.get(x.get("priority"), 2),
            status_rank.get(x.get("status_code"), 2),
            -x.get("delayed_days", 0),
            -x.get("shortage_qty", 0),
        )
    )

    return APIResponse.respond(
        {
            "months": selected_months,
            "procured": procured_list,
            "inhouse": inhouse_list,
            "raw_materials_catalog": raw_materials_catalog,
            "bundle_rm_targets": {
                bundle_rm_sku_by_id[pid]: qty for pid, qty in bundle_rm_demand.items()
            },
            "warnings": [],
        },
        200,
    )


# ── Optimized BOM Tree Helpers ──────────────────────────────────────────────

from core.models.product.BOMMaterial import BOMMaterial
from core.models.product.bombing import ProductBOM, ProductBombing


def _get_direct_components_optimized(parent_id, parent_sku=""):
    """Fetch direct components for a single parent ID.
    If BOM data has been prefetched via _prefetch_all_bom_data(),
    this will return instantly from cache without any DB queries."""
    if has_request_context():
        if not hasattr(g, "direct_comps_cache"):
            g.direct_comps_cache = {}
        cache_key = (parent_id, parent_sku)
        if cache_key in g.direct_comps_cache:
            return g.direct_comps_cache[cache_key]
        if (parent_id, "") in g.direct_comps_cache:
            return g.direct_comps_cache[(parent_id, "")]
        if parent_id in g.direct_comps_cache:
            return g.direct_comps_cache[parent_id]

        # If BOM data was prefetched and this key is missing,
        # the product simply has no BOM children — return empty.
        if getattr(g, "_bom_prefetched", False):
            g.direct_comps_cache[cache_key] = []
            return []

    components = []

    # 1. BOMMaterial
    bms = BOMMaterial.query.filter_by(parent_id=parent_id).all()
    if bms:
        for bm in bms:
            components.append(
                {
                    "component_id": bm.component_id,
                    "qty_per_unit": bm.qty_per_unit,
                    "level": bm.level or 1,
                }
            )
    # 2. ProductBOM
    elif pboms := ProductBOM.query.filter_by(parent_id=parent_id).all():
        for pbom in pboms:
            components.append(
                {
                    "component_id": pbom.component_id,
                    "qty_per_unit": pbom.qty_per_unit,
                    "level": pbom.level or 1,
                }
            )
    # 3. ProductBombing
    elif pbs := ProductBombing.query.filter_by(product_id=parent_id).all():
        for pb in pbs:
            comp_prod = _get_product_by_sku(pb.sku)
            if comp_prod:
                components.append(
                    {
                        "component_id": comp_prod.id,
                        "qty_per_unit": pb.quantity,
                        "level": 1,
                    }
                )

    if has_request_context():
        g.direct_comps_cache[cache_key] = components
    return components


def _get_positive_stock_for_product(prod):
    """
    Returns positive available stock for a product:
    - For finished_goods: Product.available_stock (Vinculum)
    - For semi-finished, RM, packaging: sum of positive quantities in Gujarat,
      Manufacturing Unit Ahmedabad, and Assembly Unit Ahmedabad godowns.
    """
    if not prod:
        return 0.0
    from core.models.product.product import TypeEnum

    if getattr(prod, "type", None) == TypeEnum.finished_goods:
        return max(0.0, float(getattr(prod, "available_stock", 0) or 0))

    if has_request_context():
        cache = getattr(g, "_godown_stock_cache", None)
        if cache is not None and prod.id in cache:
            return max(0.0, float(cache[prod.id]))

    totals, _ = _fetch_positive_godown_stock_by_product_ids([prod.id])
    val = float(totals.get(prod.id, 0.0))
    if has_request_context():
        if not hasattr(g, "_godown_stock_cache"):
            g._godown_stock_cache = {}
        g._godown_stock_cache[prod.id] = val
    return max(0.0, val)


def _build_bom_tree_optimized(
    parent_id, net_required, level, path, results_list, wip_stock_tracker=None
):
    if wip_stock_tracker is None:
        wip_stock_tracker = {}

    parent_prod = _get_product_by_id(parent_id)
    if not parent_prod:
        return

    components = _get_direct_components_optimized(parent_id, parent_prod.sku)
    for idx, comp in enumerate(components):
        comp_id = comp["component_id"]
        qty_per_unit = comp["qty_per_unit"] or 0
        comp_level_str = f"L-{comp['level']}"
        total_req = net_required * qty_per_unit

        comp_prod = _get_product_by_id(comp_id)
        if not comp_prod:
            continue

        if comp_id not in wip_stock_tracker:
            wip_stock_tracker[comp_id] = _get_positive_stock_for_product(comp_prod)

        available_wip = wip_stock_tracker[comp_id]

        if available_wip >= total_req:
            wip_stock_tracker[comp_id] -= total_req
            comp_net_required = 0.0
        else:
            comp_net_required = total_req - available_wip
            wip_stock_tracker[comp_id] = 0.0

        current_path = f"{path}{idx:03d}-"

        results_list.append(
            {
                "path": current_path,
                "sku": comp_prod.sku,
                "name": comp_prod.name,
                "image_url": safe_image_url(comp_prod.image_url),
                "level": comp_level_str,
                "uom": comp_prod.unit_of_measure,
                "qty_per_unit": round(qty_per_unit, 4),
                "total_required": round(total_req, 2),
                "available_stock": _get_positive_stock_for_product(comp_prod),
                "net_required": round(comp_net_required, 2),
            }
        )

        # Recurse with comp_net_required instead of total_req
        _build_bom_tree_optimized(
            comp_id,
            comp_net_required,
            level + 1,
            current_path,
            results_list,
            wip_stock_tracker,
        )


def _resolve_raw_materials_optimized(skus_with_net_required):
    """
    skus_with_net_required: dict mapping sku -> net_required
    Returns aggregated raw materials (leaf components / items of type raw_material).
    component_id -> total_required
    """
    raw_reqs = {}  # component_id -> total_required
    wip_stock_tracker = {}  # intermediate subassembly component_id -> remaining_stock

    def _traverse(prod_id, prod_sku, req_qty):
        components = _get_direct_components_optimized(prod_id, prod_sku)
        for comp in components:
            c_qty = comp["qty_per_unit"] or 0
            comp_id = comp["component_id"]
            comp_prod = _get_product_by_id(comp_id)
            comp_sku = comp_prod.sku if comp_prod else ""
            comp_total_req = req_qty * c_qty

            sub_components = _get_direct_components_optimized(comp_id, comp_sku)
            p_type = getattr(comp_prod, "type", None)
            type_str = str(getattr(p_type, "value", p_type) or "").lower()
            is_rm = type_str == "raw_material"

            # Intermediate subassembly: has sub-components and is not a leaf raw material
            if sub_components and not is_rm:
                if comp_id not in wip_stock_tracker:
                    wip_stock_tracker[comp_id] = _get_positive_stock_for_product(
                        comp_prod
                    )

                avail = wip_stock_tracker[comp_id]
                if avail >= comp_total_req:
                    wip_stock_tracker[comp_id] -= comp_total_req
                    needed = 0.0
                else:
                    needed = comp_total_req - avail
                    wip_stock_tracker[comp_id] = 0.0

                if needed > 0:
                    _traverse(comp_id, comp_sku, needed)
            else:
                # Leaf raw material / component: aggregate total required
                raw_reqs[comp_id] = raw_reqs.get(comp_id, 0.0) + comp_total_req

    for sku, net_req in skus_with_net_required.items():
        if net_req <= 0:
            continue
        prod = _get_product_by_sku(sku)
        if prod:
            _traverse(prod.id, prod.sku, net_req)

    return raw_reqs


# ── GET /hero/planning/bom-tree/<sku> ───────────────────────────────────────


@hero_planner_bp.route("/planning/bom-tree/<string:sku>", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_planning_bom_tree(user_id, user_role, sku):
    parent_prod = _get_product_by_sku(sku)
    if not parent_prod:
        return APIResponse.respond([], 200)

    net_required_input = request.args.get("net_required", type=float) or 0.0

    results_list = []
    _build_bom_tree_optimized(parent_prod.id, net_required_input, 1, "", results_list)

    results_list.sort(key=lambda x: x["path"])
    for item in results_list:
        item.pop("path", None)

    return APIResponse.respond(results_list, 200)


# ── POST /hero/planning/calculate-raw-materials ─────────────────────────────
@hero_planner_bp.route("/planning/calculate-raw-materials", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def calculate_hero_planning_raw_materials(user_id, user_role):
    data = request.json or {}
    skus_with_net_required = data.get("skus_with_net_required", {})
    # Raw-material demand contributed directly by bundle components (sku -> qty),
    # fixed by target/months selection — computed once at Generate time and resent
    # by the frontend on every recalculation so it isn't dropped from the totals.
    bundle_rm_targets = data.get("bundle_rm_targets", {})
    if not skus_with_net_required and not bundle_rm_targets:
        return APIResponse.respond({}, 200)

    # ── Pre-fetch all products + BOM data in bulk (eliminates N+1 queries) ──
    _prefetch_all_products_and_bom(
        extra_skus=set(skus_with_net_required.keys()) | set(bundle_rm_targets.keys())
    )
    raw_reqs = (
        _resolve_raw_materials_optimized(skus_with_net_required)
        if skus_with_net_required
        else {}
    )

    for sku, qty in bundle_rm_targets.items():
        bp = _get_product_by_sku(sku)
        if bp:
            raw_reqs[bp.id] = raw_reqs.get(bp.id, 0.0) + float(qty or 0)

    raw_materials_catalog = {}
    if raw_reqs:
        from core.models.purchase_list.purchase_list import (
            PurchaseList,
            PurchaseListItem,
            PurchaseListStatusEnum,
        )

        rm_ids = list(raw_reqs.keys())
        rm_products = []
        missing_rm_ids = []
        for rid in rm_ids:
            p = _get_product_by_id(rid)
            if p:
                rm_products.append(p)
            else:
                missing_rm_ids.append(rid)

        if missing_rm_ids:
            extra_rm = Product.query.filter(Product.id.in_(missing_rm_ids)).all()
            for p in extra_rm:
                rm_products.append(p)
                if has_request_context():
                    g.product_cache_by_id[p.id] = p
                    g.product_cache_by_sku[p.sku] = p

        open_pl_query = (
            db.session.query(
                PurchaseListItem.product_id,
                func.array_agg(PurchaseList.id).label("list_ids"),
                func.sum(PurchaseListItem.requested_qty).label("requested_qty"),
                func.sum(PurchaseListItem.purchased_qty).label("purchased_qty"),
            )
            .join(PurchaseList, PurchaseListItem.purchase_list_id == PurchaseList.id)
            .filter(PurchaseListItem.product_id.in_(rm_ids))
            .filter(PurchaseList.status != PurchaseListStatusEnum.COMPLETED)
            .group_by(PurchaseListItem.product_id)
            .all()
        )
        pl_map = {}
        for r in open_pl_query:
            pl_map[r.product_id] = {
                "list_ids": list(set([int(lid) for lid in (r.list_ids or []) if lid])),
                "requested_qty": float(r.requested_qty or 0),
                "purchased_qty": float(r.purchased_qty or 0),
            }

        # Batch-fetch Godown Inventory across Gujarat, Manufacturing Unit Ahmedabad, and Assembly Unit Ahmedabad
        rm_godown_stock, rm_godown_breakdown = (
            _fetch_positive_godown_stock_by_product_ids(rm_ids)
        )

        for rm_prod in rm_products:
            pl_data = pl_map.get(
                rm_prod.id,
                {"list_ids": [], "requested_qty": 0.0, "purchased_qty": 0.0},
            )
            avail_stock = float(rm_godown_stock.get(rm_prod.id, 0.0))
            rm_in_prod = float(
                rm_godown_breakdown.get(rm_prod.id, {}).get("manufacturing", 0.0)
            )
            total_req = round(raw_reqs.get(rm_prod.id, 0.0), 2)
            open_pl = max(
                0.0,
                float(pl_data["requested_qty"] or 0)
                - float(pl_data["purchased_qty"] or 0),
            )
            net_req = max(
                0.0,
                round(
                    total_req - max(0.0, avail_stock) - open_pl,
                    2,
                ),
            )
            rm_lt = int(rm_prod.vendor_lead_time or 14)
            today = datetime.now().date()
            rm_rd = today
            rm_start = rm_rd - timedelta(days=rm_lt)
            rm_delayed_days = (
                max(0, (today - rm_start).days)
                if today > rm_start and net_req > 0
                else 0
            )
            if net_req <= 0:
                s_code = "HOLD"
                s_text = "Hold (Fully Covered)"
            elif today > rm_start:
                s_code = "DELAYED"
                s_text = f"Delayed by {rm_delayed_days}d (Start was {rm_start.strftime('%d %b')})"
            else:
                s_code = "PROCURE_NOW"
                s_text = "Procure Now"

            raw_materials_catalog[rm_prod.sku] = {
                "product_id": rm_prod.id,
                "sku": rm_prod.sku,
                "name": rm_prod.name,
                "image_url": safe_image_url(rm_prod.image_url),
                "uom": rm_prod.unit_of_measure,
                "moq": rm_prod.moq or 0,
                "available_stock": avail_stock,
                "in_production_qty": rm_in_prod,
                "godown_breakdown": rm_godown_breakdown.get(rm_prod.id, {}),
                "total_required": total_req,
                "committed_qty": open_pl,
                "open_pl_qty": open_pl,
                "shortage_qty": net_req,
                "net_required": net_req,
                "plan_qty": net_req,
                "open_purchase_list_ids": pl_data["list_ids"],
                "purchase_list_requested_qty": pl_data["requested_qty"],
                "purchase_list_purchased_qty": pl_data["purchased_qty"],
                "priority": "NORMAL",
                "ready_by_date": rm_rd.isoformat(),
                "earliest_ready_by_date": rm_rd.isoformat(),
                "recommended_start_date": rm_start.isoformat(),
                "lead_time": rm_lt,
                "total_lead_time": rm_lt,
                "vendor_lead_time": rm_lt,
                "status_code": s_code,
                "status_text": s_text,
                "delayed_days": rm_delayed_days,
            }

    return APIResponse.respond(raw_materials_catalog, 200)


# ── GET /hero/planning/unallocated ─────────────────────────────────────────
@hero_planner_bp.route("/planning/unallocated", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)  # Strict access as requested
def get_hero_unallocated(user_id, user_role):
    """
    Returns SKUs and their total unallocated quantity from the HeroAllocationBucket.
    Optimized: uses batch queries instead of N+1 loops.
    Logs are NOT included — fetch them on-demand via /planning/unallocated-logs/<sku>.
    """
    from core.models.planner.hero_sku_targets import (
        HeroAllocationBucket,
        HeroSKUTarget,
        HeroSKUAllocationLog,
    )
    from core.models.product.product import Product

    now_str = _current_month()

    # 1. Fetch all buckets with product uom
    buckets = (
        db.session.query(HeroAllocationBucket, Product.unit_of_measure)
        .outerjoin(Product, Product.sku == HeroAllocationBucket.sku)
        .filter(HeroAllocationBucket.unallocated_qty > 0)
        .all()
    )

    if not buckets:
        return APIResponse.respond([], 200)

    subq = _latest_rev_subquery()
    direct_targets = (
        HeroSKUTarget.query.join(
            subq,
            (HeroSKUTarget.month == subq.c.sub_month)
            & (HeroSKUTarget.revision == subq.c.max_rev),
        )
        .filter(HeroSKUTarget.month >= now_str)
        .all()
    )

    # --- BATCH 1: Allocation sums in a single query (replaces N+1) ---
    alloc_sums = (
        db.session.query(
            HeroSKUAllocationLog.sku,
            HeroSKUAllocationLog.channel_name,
            HeroSKUAllocationLog.month,
            db.func.sum(HeroSKUAllocationLog.allocated_qty),
        )
        .filter(HeroSKUAllocationLog.month >= now_str)
        .group_by(
            HeroSKUAllocationLog.sku,
            HeroSKUAllocationLog.channel_name,
            HeroSKUAllocationLog.month,
        )
        .all()
    )
    alloc_sum_map = {}
    for a_sku, a_channel, a_month, a_sum in alloc_sums:
        alloc_sum_map[(a_sku, a_channel, a_month)] = a_sum or 0

    # --- BATCH 2: All products for target SKUs (replaces N+1 Product.query per target) ---
    target_skus = list(set(t.sku for t in direct_targets))
    target_products = (
        Product.query.filter(Product.sku.in_(target_skus)).all() if target_skus else []
    )
    product_map = {p.sku: p for p in target_products}

    # Build target_map and priority_map using batch-fetched data
    target_map = {}  # sku -> unfulfilled qty
    priority_map = {}  # sku -> highest priority ("DIAMOND", "HERO", "NORMAL")

    def update_priority(p_sku, p_enum):
        if p_enum:
            val = (
                p_enum.value.upper()
                if hasattr(p_enum, "value")
                else str(p_enum).upper()
            )
            if p_sku not in priority_map:
                priority_map[p_sku] = val
            else:
                curr = priority_map[p_sku]
                if curr != "DIAMOND":
                    if val == "DIAMOND":
                        priority_map[p_sku] = "DIAMOND"
                    elif curr != "HERO" and val == "HERO":
                        priority_map[p_sku] = "HERO"

    for t in direct_targets:
        if t.sku not in target_map:
            target_map[t.sku] = 0

        alloc_sum = alloc_sum_map.get((t.sku, t.channel_name, t.month), 0)
        unfulfilled = max(0, t.inventory_qty - alloc_sum)
        target_map[t.sku] += unfulfilled

        # Priority mapping using batch-fetched product data
        prod = product_map.get(t.sku)
        if prod:
            update_priority(t.sku, t.priority)

    # 2. Group by SKU and Classify
    # Pendency is deliberately not considered here: allocation is scoped to
    # current and future month targets only.
    sku_data = {}
    for b, uom in buckets:
        sku = b.sku
        if sku not in sku_data:
            unfulfilled_targets = target_map.get(sku, 0)

            category = "main" if unfulfilled_targets > 0 else "overstock"

            sku_data[sku] = {
                "sku": sku,
                "uom": uom or "units",
                "category": category,
                "priority": priority_map.get(sku, "NORMAL"),
                "total_unallocated": 0.0,
            }
        sku_data[sku]["total_unallocated"] += b.unallocated_qty

    results = list(sku_data.values())
    return APIResponse.respond(results, 200)


@hero_planner_bp.route("/planning/unallocated-logs/<string:sku>", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_unallocated_logs(user_id, user_role, sku):
    """
    Returns inbound logs for a specific SKU on-demand.
    Called when user clicks the 'Logs' button for a particular SKU.
    """
    from core.models.planner.hero_sku_targets import HeroAllocationInwardLog

    page = request.args.get("page", 1, type=int)
    limit = request.args.get("limit", 15, type=int)

    pagination = (
        HeroAllocationInwardLog.query.filter_by(sku=sku)
        .order_by(HeroAllocationInwardLog.timestamp.desc())
        .paginate(page=page, per_page=limit, error_out=False)
    )

    result = []
    for log in pagination.items:
        result.append(
            {
                "source_type": log.source_type,
                "source_id": log.source_id,
                "qty": log.qty_inwarded,
                "timestamp": log.timestamp.isoformat() if log.timestamp else None,
            }
        )

    return APIResponse.respond(
        {
            "data": result,
            "total": pagination.total,
            "page": pagination.page,
            "pages": pagination.pages,
        },
        200,
    )


@hero_planner_bp.route("/planning/allocation-context/<string:sku>", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_allocation_context(user_id, user_role, sku):
    """
    Returns full allocation context for a SKU: Bundle Status and Target Matrix.

    Pendency is deliberately excluded — allocation is scoped to current and
    future month targets only.
    """
    from core.models.planner.hero_sku_targets import (
        HeroSKUTarget,
        HeroSKUAllocationLog,
        HeroAllocationBucket,
    )
    from core.models.sales.sales_data import ProductMTDSales
    from core.models.product.product import Product
    from core.models.product.bombing import ProductBOM
    import datetime

    now = datetime.datetime.now()
    now_str = now.strftime("%Y-%m")

    # 1. Bundle Status and Bucket Data
    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.models.product.BOMMaterial import BOMMaterial

    prod = Product.query.filter_by(sku=sku).first()
    is_bundle_component = False

    if prod:
        # Fallback order: BOMMaterial -> ProductBOM -> ProductBombing
        if BOMMaterial.query.filter_by(component_id=prod.id).count() > 0:
            is_bundle_component = True
        elif ProductBOM.query.filter_by(component_id=prod.id).count() > 0:
            is_bundle_component = True
        elif ProductBombing.query.filter_by(sku=sku).count() > 0:
            is_bundle_component = True

    bucket = HeroAllocationBucket.query.filter_by(sku=sku).first()
    unallocated_qty = bucket.unallocated_qty if bucket else 0.0
    bundle_reserved_qty = bucket.bundle_reserved_qty if bucket else 0.0

    # 2. Targets Matrix
    subq = _latest_rev_subquery()
    all_future_targets = (
        HeroSKUTarget.query.join(
            subq,
            (HeroSKUTarget.month == subq.c.sub_month)
            & (HeroSKUTarget.revision == subq.c.max_rev),
        )
        .filter(HeroSKUTarget.sku == sku, HeroSKUTarget.month >= now_str)
        .order_by(HeroSKUTarget.month.asc())
        .all()
    )

    # A channel with no inventory target has nothing to allocate against, so
    # it is dropped here rather than rendered as an un-fillable row.
    future_targets = [t for t in all_future_targets if (t.inventory_qty or 0) > 0]

    months_map = {}
    for t in future_targets:
        if t.month not in months_map:
            months_map[t.month] = []

        alloc_sum = (
            db.session.query(db.func.sum(HeroSKUAllocationLog.allocated_qty))
            .filter_by(sku=sku, channel_name=t.channel_name, month=t.month)
            .scalar()
            or 0.0
        )

        sales = ProductMTDSales.query.filter_by(
            sku=sku, month=t.month, channel_name=t.channel_name
        ).first()
        mtd_sales = sales.qty_mtd if sales else 0.0

        months_map[t.month].append(
            {
                "channel_name": t.channel_name,
                "target_inv": t.inventory_qty,
                "target_sales": t.sales_qty,
                "allocated_qty": alloc_sum,
                "mtd_sales": mtd_sales,
            }
        )

    # Months left with no allocatable channel are dropped too.
    sorted_months = sorted(m for m in months_map if months_map[m])
    targets_result = []
    for m in sorted_months:
        targets_result.append({"month": m, "channels": months_map[m]})

    return APIResponse.respond(
        {
            "unallocated_qty": unallocated_qty,
            "bundle_reserved_qty": bundle_reserved_qty,
            "is_bundle_component": is_bundle_component,
            "targets": targets_result,
        },
        200,
    )


@hero_planner_bp.route("/planning/allocate", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def allocate_hero_stock(user_id, user_role):
    """
    Allocates unallocated stock to current/future month targets.

    Pendency is deliberately not handled here — allocation is scoped to
    current and future month targets only.

    Payload:
    {
      "sku": "SKU1",
      "target_allocations": [
         {"month": "2026-06", "channel_name": "Retail", "qty": 50}
      ]
    }
    """
    from core.models.planner.hero_sku_targets import (
        HeroAllocationBucket,
        HeroSKUAllocationLog,
        HeroSKUTarget,
    )
    import datetime

    data = request.get_json()
    sku = data.get("sku")
    target_allocs = data.get("target_allocations", [])
    bundle_reserved_qty = data.get("bundle_reserved_qty")

    if not sku:
        return APIResponse.respond({"error": "SKU is required"}, 400)

    # Validate Target Rules
    for ta in target_allocs:
        t_month = ta.get("month")
        t_channel = ta.get("channel_name")
        qty = float(ta.get("qty", 0))
        if qty <= 0:
            continue

        now_month_str = datetime.datetime.now().strftime("%Y-%m")
        if t_month < now_month_str:
            return APIResponse.respond(
                {"error": f"Cannot allocate to past month ({t_month})."}, 400
            )

        rev = _get_latest_revision_for_month(t_month)
        target = HeroSKUTarget.query.filter_by(
            sku=sku, month=t_month, channel_name=t_channel, revision=rev
        ).first()
        if not target or target.inventory_qty <= 0:
            return APIResponse.respond(
                {
                    "error": f"No valid target for {sku} in {t_channel} for {t_month} (Requires Inventory Qty > 0)."
                },
                400,
            )

        # Never allocate past what the target asked for.  Existing allocations
        # are summed across every revision, because a revision bump does not
        # release a reservation.
        from sqlalchemy import func as _func

        already = float(
            db.session.query(
                _func.coalesce(_func.sum(HeroSKUAllocationLog.allocated_qty), 0.0)
            )
            .filter(
                HeroSKUAllocationLog.sku == sku,
                HeroSKUAllocationLog.month == t_month,
                HeroSKUAllocationLog.channel_name == t_channel,
            )
            .scalar()
            or 0.0
        )
        remaining = float(target.inventory_qty or 0) - already
        if qty > remaining:
            return APIResponse.respond(
                {
                    "error": (
                        f"Cannot allocate {qty:g} to {t_channel} for {t_month}. "
                        f"Target is {float(target.inventory_qty or 0):g}, already "
                        f"allocated {already:g}, so only {max(0.0, remaining):g} remains."
                    )
                },
                400,
            )

    # Rule: Chronological Fulfillment
    if target_allocs:
        future_months_attempted = sorted(
            list(set([ta.get("month") for ta in target_allocs]))
        )
        if future_months_attempted:
            now_str = datetime.datetime.now().strftime("%Y-%m")
            for m in future_months_attempted:
                subq = _latest_rev_subquery()
                earlier_targets = (
                    HeroSKUTarget.query.join(
                        subq,
                        (HeroSKUTarget.month == subq.c.sub_month)
                        & (HeroSKUTarget.revision == subq.c.max_rev),
                    )
                    .filter(
                        HeroSKUTarget.sku == sku,
                        HeroSKUTarget.month >= now_str,
                        HeroSKUTarget.month < m,
                    )
                    .all()
                )
                for et in earlier_targets:
                    if et.inventory_qty > 0:
                        alloc_sum = (
                            db.session.query(
                                db.func.sum(HeroSKUAllocationLog.allocated_qty)
                            )
                            .filter_by(
                                sku=sku, channel_name=et.channel_name, month=et.month
                            )
                            .scalar()
                            or 0
                        )
                        current_req_qty = sum(
                            [
                                float(ta.get("qty", 0))
                                for ta in target_allocs
                                if ta.get("month") == et.month
                                and ta.get("channel_name") == et.channel_name
                            ]
                        )
                        if (alloc_sum + current_req_qty) < et.inventory_qty:
                            return APIResponse.respond(
                                {
                                    "error": f"Please fulfill {et.month} {et.channel_name} target fully before allocating to {m}."
                                },
                                400,
                            )

    total_requested = sum([float(a.get("qty", 0)) for a in target_allocs])

    try:
        # 1. Check if we have enough unallocated stock
        all_buckets = (
            HeroAllocationBucket.query.filter_by(sku=sku)
            .order_by(HeroAllocationBucket.month.asc())
            .all()
        )
        active_buckets = [b for b in all_buckets if b.unallocated_qty > 0]
        total_available = sum([b.unallocated_qty for b in active_buckets])

        current_bundle_reserved = sum([b.bundle_reserved_qty for b in all_buckets])
        new_bundle_reserved = (
            float(bundle_reserved_qty)
            if bundle_reserved_qty is not None
            else current_bundle_reserved
        )

        if total_requested + new_bundle_reserved > total_available:
            return APIResponse.respond(
                {
                    "error": f"Insufficient unallocated stock. Total Requested/Reserved: {total_requested + new_bundle_reserved}, Absolute Available: {total_available}"
                },
                400,
            )

        # Overwrite bundle_reserved_qty in the first available bucket
        if bundle_reserved_qty is not None and all_buckets:
            all_buckets[0].bundle_reserved_qty = new_bundle_reserved
            for b in all_buckets[1:]:
                b.bundle_reserved_qty = 0.0

        # 2. Deduct from active buckets (FIFO by month)
        remaining_to_deduct = total_requested
        for b in active_buckets:
            if remaining_to_deduct <= 0:
                break
            if b.unallocated_qty <= remaining_to_deduct:
                remaining_to_deduct -= b.unallocated_qty
                b.unallocated_qty = 0.0
            else:
                b.unallocated_qty -= remaining_to_deduct
                remaining_to_deduct = 0.0

        # 3. Handle Target Allocations
        for ta in target_allocs:
            qty = float(ta.get("qty", 0))
            if qty <= 0:
                continue

            ta_month = ta.get("month")
            new_log = HeroSKUAllocationLog(
                sku=sku,
                channel_name=ta.get("channel_name"),
                month=ta_month,
                # Stamp the revision in force when the allocation was booked.
                revision=_get_latest_revision_for_month(ta_month),
                allocated_qty=qty,
                allocated_by=user_id,
                # plan_id, document_type, document_id are NULL since it comes from general bucket
            )
            db.session.add(new_log)

        db.session.commit()

        # The Bundle SKU planner reads allocated/unallocated out of the cached
        # planner details payload, so that key has to go.  Only that key: the
        # SKU list and drops are unaffected, and dropping "planner_po_synced"
        # would force an expensive PO re-sync on the next page load.
        try:
            if cache:
                cache.delete("planner_skus_details")
        except Exception:
            pass

        # Return updated unallocated total so frontend can update locally
        updated_buckets = HeroAllocationBucket.query.filter_by(sku=sku).all()
        new_total = sum(b.unallocated_qty for b in updated_buckets)

        return APIResponse.respond(
            {
                "message": "Allocation successful",
                "updated_sku": {"sku": sku, "total_unallocated": new_total},
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── GET /hero/planning/available-months ───────────────────────────────────────


@hero_planner_bp.route("/planning/available-months", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_available_planning_months(user_id, user_role):
    """
    Returns distinct current and future target months.
    """
    current_month = _current_month()
    from sqlalchemy import distinct

    target_months_query = (
        db.session.query(distinct(HeroSKUTarget.month))
        .filter(HeroSKUTarget.month >= current_month)
        .order_by(distinct(HeroSKUTarget.month).asc())
        .all()
    )
    available = [m[0] for m in target_months_query if m[0]]
    return APIResponse.respond(
        {
            "available": available,
            "planned": [],
        },
        200,
    )


# ── GET /hero/allocations ──────────────────────────────────────────────────


@hero_planner_bp.route("/allocations", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_allocations(user_id, user_role):
    """
    Return allocation history for a specific month.
    Query param `month`: YYYY-MM
    Returns:
    {
        allocations: {
            sku: {
                channel_name: {
                    total_allocated: int,
                    logs: [ { qty, timestamp, allocated_by } ]
                }
            }
        }
    }
    """
    month = request.args.get("month")
    if not month:
        return APIResponse.respond({"error": "month param required (YYYY-MM)"}, 400)

    from core.models.planner.hero_sku_targets import HeroSKUAllocationLog
    from core.models.user.user import User

    logs = (
        db.session.query(HeroSKUAllocationLog, User.email.label("user_name"))
        .outerjoin(User, HeroSKUAllocationLog.allocated_by == User.id)
        .filter(HeroSKUAllocationLog.month == month)
        .order_by(HeroSKUAllocationLog.allocated_at.desc())
        .all()
    )

    allocation_map = {}
    for log, user_name in logs:
        sku = log.sku
        ch = log.channel_name

        if sku not in allocation_map:
            allocation_map[sku] = {}
        if ch not in allocation_map[sku]:
            allocation_map[sku][ch] = {"total_allocated": 0, "logs": []}

        allocation_map[sku][ch]["total_allocated"] += log.allocated_qty
        allocation_map[sku][ch]["logs"].append(
            {
                "qty": log.allocated_qty,
                "timestamp": log.allocated_at.isoformat() if log.allocated_at else None,
                "allocated_by": user_name or "System",
            }
        )

    return APIResponse.respond({"allocations": allocation_map}, 200)


# ── POST /hero/planning/raise-pr ───────────────────────────────────────


@hero_planner_bp.route("/planning/raise-pr", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def raise_hero_pr_directly(user_id, user_role):
    """
    Directly inserts a PR and its bifurcations for selected items.
    """
    from datetime import timedelta

    data = request.get_json() or {}
    items = data.get("items", [])
    remarks = data.get("remarks", "")

    if not items:
        return APIResponse.respond({"error": "items are required"}, 400)

    from core.models.procurement.pr import PR
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.mr_type import MRType
    from core.models.procurement.mr_department import MRDepartment
    from core.models.procurement.mr_reason import MRReason
    from core.models.product.product import Product
    from core.libs import helpers

    mr_type = MRType.query.filter(
        func.lower(MRType.name).like("%finished%goods%")
    ).first()
    mr_dept = MRDepartment.query.filter(
        func.lower(MRDepartment.name).like("%production%")
    ).first()
    mr_reason = MRReason.query.filter(
        func.lower(MRReason.name).like("%inventory%")
    ).first()

    type_id = mr_type.id if mr_type else None
    dept_id = mr_dept.id if mr_dept else None
    reason_id = mr_reason.id if mr_reason else None

    now = helpers.get_ist_now_datetime()

    new_pr = PR(
        owner=user_id,
        is_new=True,
        remarks=remarks,
        location="Ahmedabad",
        type=type_id,
        department=dept_id,
        reason=reason_id,
        is_priority=False,
        created_by=user_id,
        created_at=now,
        updated_by=user_id,
        updated_at=now,
    )
    db.session.add(new_pr)
    db.session.flush()

    for item in items:
        sku = item.get("sku")
        qty = item.get("qty")
        if not sku or qty is None or float(qty) <= 0:
            continue

        prod = Product.query.filter_by(sku=sku).first()
        if not prod:
            continue

        bif = SkuPRBifurcation(
            prid=new_pr.id,
            skuid=prod.id,
            qty=float(qty),
            delivery_date=now.date() + timedelta(days=30),
            remarks=f"Raised from Hero Sku Planner: {remarks}".strip(),
        )
        db.session.add(bif)

    db.session.commit()
    return APIResponse.respond(
        {"message": "PR Generated Successfully", "pr_id": new_pr.id}, 200
    )


# ── POST /hero/planning/raise-purchase-list ────────────────────────


@hero_planner_bp.route("/planning/raise-purchase-list", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def raise_hero_purchase_list_directly(user_id, user_role):
    data = request.get_json() or {}
    items = data.get("items", [])
    remarks = data.get("remarks", "")

    if not items:
        return APIResponse.respond({"error": "items are required"}, 400)

    from core.models.purchase_list.purchase_list import (
        PurchaseList,
        PurchaseListItem,
        PurchaseListStatusEnum,
    )
    from core.models.procurement.mr_type import MRType
    from core.models.procurement.mr_department import MRDepartment
    from core.models.procurement.mr_reason import MRReason
    from core.models.procurement.mr_location import MRLocation
    from core.models.product.product import Product
    from core.libs import helpers
    from datetime import timedelta

    type_db = MRType.query.filter(
        func.lower(MRType.name).like("%raw%material%")
    ).first()
    reason_db = MRReason.query.filter(
        func.lower(MRReason.name).like("%inventory%")
    ).first()
    dept_db = MRDepartment.query.filter(
        func.lower(MRDepartment.name).like("%production%")
    ).first()
    loc_db = MRLocation.query.filter(
        func.lower(MRLocation.name).like("%ahmedabad%")
    ).first()

    now = helpers.get_ist_now_datetime()
    deadline = now.date() + timedelta(days=30)

    new_pl = PurchaseList(
        type_id=type_db.id if type_db else None,
        reason_id=reason_db.id if reason_db else None,
        location_id=loc_db.id if loc_db else None,
        department_id=dept_db.id if dept_db else None,
        title=f"Hero Planner PL - {now.strftime('%d %b %Y')}",
        deadline=deadline,
        remarks=remarks or "Raised from Hero SKU Planner",
        created_by_id=user_id,
        status=PurchaseListStatusEnum.PENDING,
    )
    db.session.add(new_pl)
    db.session.flush()

    for item in items:
        sku = item.get("sku")
        qty = item.get("qty")
        if not sku or qty is None or float(qty) <= 0:
            continue

        prod = Product.query.filter_by(sku=sku).first()
        if not prod:
            continue

        list_item = PurchaseListItem(
            purchase_list_id=new_pl.id, product_id=prod.id, requested_qty=float(qty)
        )
        db.session.add(list_item)

    db.session.commit()
    return APIResponse.respond(
        {
            "message": "Purchase List Generated Successfully",
            "purchase_list_id": new_pl.id,
        },
        200,
    )


# ── POST /hero/planning/raise-ticket ───────────────────────────────


@hero_planner_bp.route("/planning/raise-ticket", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def raise_hero_ticket_directly(user_id, user_role):
    data = request.get_json() or {}
    items = data.get("items", [])
    remarks = data.get("remarks", "")

    if not items:
        return APIResponse.respond({"error": "items are required"}, 400)

    from core.models.Project.Ticket import Ticket
    from core.models.Project.Ticket_sku import TicketSku
    from core.models.user.user import User
    from core.models.product.product import Product
    from core.libs import helpers
    from datetime import timedelta

    owner = User.query.filter_by(email="preksha@hairdramacompany.com").first()
    owner_id = owner.id if owner else user_id

    now = helpers.get_ist_now_datetime()
    deadline_date = (now + timedelta(days=30)).strftime("%Y-%m-%d")

    ticket = Ticket(
        requester_id=user_id,
        created_by=user_id,
        updated_by=user_id,
        project_name=f"Hero Production Ticket - {now.strftime('%d %b %Y')}",
        owner_id=owner_id,
        ticket_type="Inventory",
        deadline_date=deadline_date,
        remarks=remarks or "Raised from Hero SKU Planner",
        assigned_department="Production",
    )
    db.session.add(ticket)
    db.session.flush()

    for item in items:
        sku = item.get("sku")
        qty = item.get("qty")
        if not sku or qty is None or float(qty) <= 0:
            continue

        prod = Product.query.filter_by(sku=sku).first()
        if not prod:
            continue

        t_sku = TicketSku(
            ticket_id=ticket.project_id, sku_id=prod.id, qty=float(qty), uom="units"
        )
        db.session.add(t_sku)

    db.session.commit()

    return APIResponse.respond(
        {"message": "Ticket Generated Successfully", "ticket_id": ticket.project_id},
        200,
    )


# ── POST /hero/planning/add-supplementary-sku ───────────────────────


# ── ALLOCATION & GODOWN INVENTORY HELPERS ───────────────────────────────────

GODOWN_STOCK_LOCATIONS = [
    "Gujarat",
    "Manufacturing Unit Ahmedabad",
    "Manufacturing Unit  Ahmedabad",
    "Assembly Unit Ahmedabad",
    "Assembly Unit  Ahmedabad",
]


def _fetch_positive_godown_stock_by_product_ids(product_ids):
    """
    Returns:
    - total_by_pid: {product_id: positive_qty_sum}
    - breakdown_by_pid: {product_id: {"gujarat": X, "manufacturing": Y, "assembly": Z}}
    Clamping any negative godown quantities in Tally to 0.0.
    """
    if not product_ids:
        return {}, {}

    from core.models.procurement.godown_inventory import GodownInventory
    from sqlalchemy import func, case

    valid_ids = [pid for pid in product_ids if pid]
    if not valid_ids:
        return {}, {}

    rows = (
        db.session.query(
            GodownInventory.product_id,
            GodownInventory.location,
            func.sum(
                case((GodownInventory.qty > 0, GodownInventory.qty), else_=0.0)
            ).label("positive_qty"),
        )
        .filter(
            GodownInventory.product_id.in_(valid_ids),
            func.trim(GodownInventory.location).in_(GODOWN_STOCK_LOCATIONS),
        )
        .group_by(GodownInventory.product_id, GodownInventory.location)
        .all()
    )

    total_by_pid = {}
    breakdown_by_pid = {}

    for pid, loc, pos_qty in rows:
        val = float(pos_qty or 0.0)
        if val <= 0:
            continue
        total_by_pid[pid] = total_by_pid.get(pid, 0.0) + val
        b = breakdown_by_pid.setdefault(
            pid, {"gujarat": 0.0, "manufacturing": 0.0, "assembly": 0.0}
        )
        loc_clean = loc.strip().lower() if loc else ""
        if "gujarat" in loc_clean:
            b["gujarat"] += val
        elif "manufacturing" in loc_clean:
            b["manufacturing"] += val
        elif "assembly" in loc_clean:
            b["assembly"] += val

    return total_by_pid, breakdown_by_pid


def _get_all_targeted_and_bom_skus(min_month_str=None):
    """
    Returns the set of all SKUs involved in hero planning for min_month_str onwards:
    - Direct Hero target SKUs (Finished Goods / Bundles)
    - Full recursive BOM explosion: direct components, subassemblies, raw materials, packaging.
    """
    import datetime
    from core.models.planner.hero_sku_targets import HeroSKUTarget
    from core.models.product.product import Product

    if not min_month_str:
        now = datetime.datetime.now()
        min_month_str = now.strftime("%Y-%m")

    subq = _latest_rev_subquery()
    targets = (
        db.session.query(HeroSKUTarget.sku)
        .join(
            subq,
            (HeroSKUTarget.month == subq.c.sub_month)
            & (HeroSKUTarget.revision == subq.c.max_rev),
        )
        .filter(HeroSKUTarget.month >= min_month_str)
        .distinct()
        .all()
    )
    target_skus = {t[0] for t in targets if t[0]}
    if not target_skus:
        return set()

    prods = Product.query.filter(Product.sku.in_(list(target_skus))).all()
    all_sku_set = set(target_skus)
    queue = [p.id for p in prods if p.id]
    visited_ids = set(queue)

    while queue:
        pid = queue.pop(0)
        comps = _get_direct_components_optimized(pid)
        for c in comps:
            cid = c.get("component_id")
            if cid and cid not in visited_ids:
                visited_ids.add(cid)
                queue.append(cid)

    comp_prods = Product.query.filter(Product.id.in_(list(visited_ids))).all()
    for cp in comp_prods:
        if cp.sku:
            all_sku_set.add(cp.sku)

    return all_sku_set


def seed_snapshot_for_new_skus(skus, target_month=None):
    """
    Ensures that newly targeted SKUs and all their BOM components have an opening
    snapshot in HeroMonthlySnapshot for target_month (defaults to current month).
    """
    from core.models.planner.hero_sku_targets import HeroMonthlySnapshot
    from core.models.product.product import Product, TypeEnum
    from core.libs import helpers

    if not skus:
        return
    if target_month is None:
        target_month = _current_month()

    prods = Product.query.filter(Product.sku.in_(list(skus))).all()
    all_sku_set = set(skus)
    queue = [p.id for p in prods if p.id]
    visited_ids = set(queue)

    while queue:
        pid = queue.pop(0)
        comps = _get_direct_components_optimized(pid)
        for c in comps:
            cid = c.get("component_id")
            if cid and cid not in visited_ids:
                visited_ids.add(cid)
                queue.append(cid)

    all_prods = Product.query.filter(
        (Product.sku.in_(list(all_sku_set))) | (Product.id.in_(list(visited_ids)))
    ).all()

    existing_snaps = {
        s.sku
        for s in HeroMonthlySnapshot.query.filter(
            HeroMonthlySnapshot.sku.in_([p.sku for p in all_prods if p.sku]),
            HeroMonthlySnapshot.month == target_month,
        ).all()
    }

    missing_prods = [p for p in all_prods if p.sku and p.sku not in existing_snaps]
    if not missing_prods:
        return

    non_fg_pids = [
        p.id for p in missing_prods if p.type != TypeEnum.finished_goods and p.id
    ]
    godown_totals, _ = _fetch_positive_godown_stock_by_product_ids(non_fg_pids)

    for p in missing_prods:
        if p.type == TypeEnum.finished_goods:
            stk = float(p.available_stock or 0.0)
        else:
            stk = float(godown_totals.get(p.id, 0.0))

        db.session.add(
            HeroMonthlySnapshot(
                sku=p.sku,
                month=target_month,
                captured_stock=max(0.0, stk),
                captured_at=helpers.get_ist_now_aware(),
            )
        )
    db.session.commit()


# ── ALLOCATION HELPER ─────────────────────────────────────────────────────────


def _get_targeted_component_skus(min_month_str=None):
    """
    Returns the set of directly-targeted Hero SKUs (current/future months).
    Bundles are tracked under their own SKU (they carry their own
    available_stock and get inwarded directly via Gate Entry / Tickets /
    Assembling tickets), so no BOM explosion into components is done here.

    Scoped to each month's LATEST revision, locked or not: a SKU dropped in the
    newest revision stops being tracked, and one added by it starts.
    """
    import datetime
    from core.models.planner.hero_sku_targets import HeroSKUTarget
    from core.models.product.product import Product

    if not min_month_str:
        now = datetime.datetime.now()
        min_month_str = now.strftime("%Y-%m")

    # Per-request memoization: push_to_hero_allocation_bucket calls this once per
    # inwarded item, so within a single gate-entry / ticket request the identical
    # target set would otherwise be recomputed many times. The set is derived only
    # from HeroSKUTarget, which is not written during those requests, so caching it
    # for the request (keyed by min_month_str) is safe.
    if has_request_context():
        memo = getattr(g, "_targeted_skus_memo", None)
        if memo is None:
            memo = g._targeted_skus_memo = {}
        if min_month_str in memo:
            return memo[min_month_str]

    subq = _latest_rev_subquery()
    targets = (
        db.session.query(HeroSKUTarget.sku)
        .join(
            subq,
            (HeroSKUTarget.month == subq.c.sub_month)
            & (HeroSKUTarget.revision == subq.c.max_rev),
        )
        .filter(HeroSKUTarget.month >= min_month_str)
        .distinct()
        .all()
    )
    target_skus = [t[0] for t in targets]

    trackable_skus = set()
    if target_skus:
        existing_skus = {
            p.sku for p in Product.query.filter(Product.sku.in_(target_skus)).all()
        }
        trackable_skus = {sku for sku in target_skus if sku in existing_skus}

    if has_request_context():
        g._targeted_skus_memo[min_month_str] = trackable_skus
    return trackable_skus


def push_to_hero_allocation_bucket(sku, qty, source_type, source_id):
    """
    Safely pushes inwarded quantities (from Gate Entry or Tickets) to the unallocated bucket.
    Only pushes if the SKU is a "Targeted" SKU (or its component) in the current or future months.
    """
    import datetime
    from core.models.planner.hero_sku_targets import (
        HeroAllocationBucket,
        HeroAllocationInwardLog,
    )

    if qty <= 0:
        return

    trackable_skus = _get_targeted_component_skus()
    if sku not in trackable_skus:
        return  # Not a targeted SKU, skip allocation tracking

    now = datetime.datetime.now()
    current_month_str = now.strftime("%Y-%m")

    # Find or create bucket (ignoring month column conceptually, but keeping it for reference)
    bucket = HeroAllocationBucket.query.filter_by(sku=sku).first()
    if not bucket:
        bucket = HeroAllocationBucket(
            sku=sku, month=current_month_str, unallocated_qty=qty
        )
        db.session.add(bucket)
    else:
        bucket.unallocated_qty = (bucket.unallocated_qty or 0.0) + qty
        bucket.month = (
            current_month_str  # Update reference to latest modification month
        )

    # Log the inward
    log = HeroAllocationInwardLog(
        sku=sku, source_type=source_type, source_id=source_id, qty_inwarded=qty
    )
    db.session.add(log)


def seed_allocation_bucket_for_new_skus(skus):
    """
    Open an unallocated bucket for SKUs that have just been targeted for the
    first time (no current/future target existed before this save).

    The bucket opens at the SKU's live stock at that moment, mirroring what the
    month-end snapshot cron would otherwise have captured for it.  Nothing is
    inwarded and no HeroAllocationInwardLog is written: this is an opening
    balance, not a receipt.
    """
    from core.models.planner.hero_sku_targets import HeroAllocationBucket

    if not skus:
        return

    current_month_str = _current_month()
    existing = {
        b.sku
        for b in HeroAllocationBucket.query.filter(
            HeroAllocationBucket.sku.in_(list(skus))
        ).all()
    }
    to_seed = [s for s in skus if s not in existing]
    if not to_seed:
        return

    stock_by_sku = {
        p.sku: float(p.available_stock or 0)
        for p in Product.query.filter(Product.sku.in_(to_seed)).all()
    }

    for sku in to_seed:
        db.session.add(
            HeroAllocationBucket(
                sku=sku,
                month=current_month_str,
                unallocated_qty=max(0.0, stock_by_sku.get(sku, 0.0)),
            )
        )

    # Seed snapshot baseline for newly targeted SKUs and their full BOM hierarchy
    try:
        seed_snapshot_for_new_skus(skus, current_month_str)
    except Exception as ex_seed:
        print(f"Error seeding snapshots for new skus: {ex_seed}")


def reconcile_allocations_for_target_change(month, changes):
    """
    Keep virtual allocations in step after targets are saved for `month`.

    `changes` is a list of {sku, channel, old_qty, new_qty} covering only the
    (sku, channel) pairs whose inventory target actually moved.  Every rule is
    applied PER CHANNEL — netting a SKU's channels together would let a cut on
    one channel pull stock onto another.

    An allocation reserves a TARGET, not physical stock, so a target change is
    never settled by blindly adding to or removing from the bucket.  The
    invariant maintained here is:

        allocated(sku, channel, month) <= target(sku, channel, month)

    and it is enforced by converging on it, so saving twice changes nothing the
    second time:

      * target INCREASED -> pull the shortfall forward out of this channel's
        own furthest FUTURE-month allocations, but never past the new target.
        Total allocated is unchanged — stock set aside for later simply moves
        nearer — so the bucket is untouched.  With nothing further out to pull,
        the extra demand is left unallocated and surfaces as shortage.

      * target REDUCED -> release the excess above the new target back to the
        unallocated bucket, but never below what this channel has already sold
        (ProductMTDSales for the month).

      * SKU/channel REMOVED from the revision -> deliberately untouched.  The
        reserved qty may already be sold or dispatched, and reverting it would
        overstate the bucket.  Removed pairs never appear in `changes`.

    Returns human-readable notes describing what moved.
    """
    from core.models.planner.hero_sku_targets import (
        HeroAllocationBucket,
        HeroSKUAllocationLog,
    )
    from core.models.sales.sales_data import ProductMTDSales
    from sqlalchemy import func

    notes = []
    changes = [
        c
        for c in (changes or [])
        if abs(float(c["new_qty"]) - float(c["old_qty"])) > 1e-9
    ]
    if not changes:
        return notes

    skus = sorted({c["sku"] for c in changes})
    month_revision = _get_latest_revision_for_month(month)

    # Allocation logs for this month onwards, grouped per (sku, channel).
    logs_by_key = {}
    for log in (
        HeroSKUAllocationLog.query.filter(HeroSKUAllocationLog.sku.in_(skus))
        .filter(HeroSKUAllocationLog.month >= month)
        .all()
    ):
        logs_by_key.setdefault((log.sku, log.channel_name), []).append(log)

    # Sold qty per (sku, channel) for this month — the floor for any release.
    sold_by_key = {
        (r.sku, r.channel_name): float(r.qty or 0)
        for r in db.session.query(
            ProductMTDSales.sku,
            ProductMTDSales.channel_name,
            func.sum(ProductMTDSales.qty_mtd).label("qty"),
        )
        .filter(ProductMTDSales.sku.in_(skus), ProductMTDSales.month == month)
        .group_by(ProductMTDSales.sku, ProductMTDSales.channel_name)
        .all()
    }

    buckets = {
        b.sku: b
        for b in HeroAllocationBucket.query.filter(
            HeroAllocationBucket.sku.in_(skus)
        ).all()
    }

    def _bucket_for(sku):
        bucket = buckets.get(sku)
        if bucket is None:
            bucket = HeroAllocationBucket(
                sku=sku, month=_current_month(), unallocated_qty=0.0
            )
            db.session.add(bucket)
            buckets[sku] = bucket
        return bucket

    for c in changes:
        sku = c["sku"]
        channel = c["channel"]
        new_qty = float(c["new_qty"])
        delta = new_qty - float(c["old_qty"])

        logs = logs_by_key.get((sku, channel), [])
        this_month = [l for l in logs if l.month == month]
        allocated_now = sum(float(l.allocated_qty or 0) for l in this_month)

        if delta > 0:
            # Only pull in what this channel can still absorb this month.
            room = max(0.0, new_qty - allocated_now)
            remaining = min(delta, room)
            if remaining <= 0:
                continue

            future = sorted(
                [l for l in logs if l.month > month],
                key=lambda l: l.month,
                reverse=True,
            )
            moved = 0.0
            for fl in future:
                if remaining <= 0:
                    break
                take = min(float(fl.allocated_qty or 0), remaining)
                if take <= 0:
                    continue
                fl.allocated_qty = float(fl.allocated_qty or 0) - take
                fl.remarks = (
                    f"{fl.remarks or ''}\nPulled {take:g} forward to {month} "
                    f"after target increase"
                ).strip()
                db.session.add(
                    HeroSKUAllocationLog(
                        sku=sku,
                        channel_name=channel,
                        month=month,
                        revision=month_revision,
                        allocated_qty=take,
                        allocated_by=fl.allocated_by,
                        remarks=f"Pulled forward from {fl.month} after target increase",
                    )
                )
                remaining -= take
                moved += take

            if moved > 0:
                notes.append(
                    f"{sku} / {channel}: pulled {moved:g} forward into {month}"
                )

        else:
            # Release only the excess above the new target, never below sold.
            sold = sold_by_key.get((sku, channel), 0.0)
            floor = max(new_qty, sold)
            to_release = max(0.0, allocated_now - floor)
            if to_release <= 0:
                continue

            remaining = to_release
            for l in sorted(this_month, key=lambda x: x.id, reverse=True):
                if remaining <= 0:
                    break
                take = min(float(l.allocated_qty or 0), remaining)
                if take <= 0:
                    continue
                l.allocated_qty = float(l.allocated_qty or 0) - take
                l.remarks = (
                    f"{l.remarks or ''}\nReleased {take:g} after target reduction"
                ).strip()
                remaining -= take

            bucket = _bucket_for(sku)
            bucket.unallocated_qty = float(bucket.unallocated_qty or 0) + to_release

            note = f"{sku} / {channel}: released {to_release:g} back to the bucket"
            if sold > new_qty:
                note += f" (held {sold:g} already sold)"
            notes.append(note)

    return notes


from core.libs.user_helper import api_key_required, api_key_or_jwt_required

# ── CRON /hero/planning/cron/sync-stock ───────────────────────────────────────


@hero_planner_bp.route("/planning/cron/sync-stock", methods=["POST"])
@api_key_required
def sync_stock_cron():
    """
    1. Authenticate using API_KEY header.
    2. Sync live stock from Vinculum and bulk update Products table.
    """
    import os
    import datetime
    from sqlalchemy import text
    from psycopg2.extras import execute_values
    from core.models.product.product import Product, TypeEnum
    from core.models.app_settings import AppSettings
    from core.apis.project.pendency import get_all_vinculum_inventory
    from core.libs import helpers
    import pytz

    try:
        # 1. Fetch Vinculum Inventory
        vinculum_inventory, error_message = get_all_vinculum_inventory()
        if error_message:
            return APIResponse.respond(
                {"error": f"Vinculum API fetch failed: {error_message}"}, 500
            )
        if not vinculum_inventory:
            return APIResponse.respond(
                {"error": "No inventory data returned from Vinculum, sync aborted."},
                500,
            )

        # 2. Process Vinculum Data
        stock_map = {}
        for item in vinculum_inventory:
            try:
                sku = str(item.get("skuCode", "")).strip().upper()
                qty = int(float(item.get("qty", 0)))
                if sku:
                    stock_map[sku] = stock_map.get(sku, 0) + qty
            except (ValueError, KeyError):
                return APIResponse.respond(
                    {"error": f"Data validation failed for SKU: {item.get('skuCode')}"},
                    500,
                )

        if not stock_map:
            return APIResponse.respond(
                {"error": "No valid SKU data to process from Vinculum."}, 500
            )

        uploaded_skus_list = list(stock_map.keys())

        # 3. Filter Existing SKUs in DB
        existing_skus = set(
            r[0]
            for r in db.session.query(Product.sku)
            .filter(
                Product.sku.in_(uploaded_skus_list),
                Product.type != TypeEnum.raw_material,
                Product.type != TypeEnum.packaging,
                Product.type != TypeEnum.semi_finished,
            )
            .all()
        )

        update_tuples = []
        for sku in uploaded_skus_list:
            if sku in existing_skus:
                update_tuples.append((sku, stock_map[sku]))

        if not update_tuples:
            return APIResponse.respond(
                {"error": "No matching SKUs found in products table."}, 500
            )

        # 4. Bulk DB Update
        update_sql = """
            UPDATE products AS p
            SET available_stock = v.available_qty
            FROM (VALUES %s) AS v(sku, available_qty)
            WHERE p.sku = v.sku;
        """

        target_skus_query = (
            db.session.query(Product.sku)
            .filter(
                Product.type != TypeEnum.raw_material,
                Product.type != TypeEnum.packaging,
                Product.type != TypeEnum.semi_finished,
            )
            .all()
        )
        all_target_skus = set(r[0] for r in target_skus_query)
        skus_to_reset = list(all_target_skus - set(uploaded_skus_list))

        with db.engine.connect() as conn:
            with conn.begin():
                cur = conn.connection.cursor()
                execute_values(cur, update_sql, update_tuples, template="(%s, %s)")

                if skus_to_reset:
                    sql_reset = text(
                        "UPDATE products SET available_stock = 0 WHERE sku = ANY(:skus)"
                    )
                    conn.execute(sql_reset, {"skus": skus_to_reset})

                key = "last_stock_upload_time"
                now_str = datetime.datetime.now(
                    pytz.timezone("Asia/Kolkata")
                ).isoformat()
                setting = (
                    db.session.query(AppSettings).filter_by(setting_key=key).first()
                )
                if setting:
                    setting.setting_value = now_str
                else:
                    db.session.add(AppSettings(setting_key=key, setting_value=now_str))
                db.session.commit()

        # Invalidate Caches
        from core import cache

        cache.delete("last_stock_upload_time")
        cache.delete("pendency-summary")
        cache.delete("all-pendency:sensitive")
        cache.delete("all-pendency:non-sensitive")
        cache.clear()

        return APIResponse.respond({"message": "Vinculum stock sync successful"}, 200)

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── POST /hero/targets/export-report ──────────────────────────────────────────


@hero_planner_bp.route("/targets/export-report", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def export_channel_report(user_id, user_role):
    """
    Generate a channel-wise XLSX report for the selected month.
    Request body: { "month": "YYYY-MM", "channels": ["Shopify", "Blinkit", ...] }
    Returns an XLSX file with one sheet per selected channel.
    Each sheet contains: targeted SKUs + non-targeted SKUs that had sales.
    Columns: SKU, Product Name, Is Targeted, Priority, Inv Target, Allocation Qty,
             Allocation %, Sales Target, MTD Sales, Sales Achievement %, Inv Achievement %
    """
    import openpyxl
    from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
    from io import BytesIO
    from flask import send_file
    from core.models.planner.hero_sku_targets import (
        HeroSKUTarget,
        HeroSKUAllocationLog,
    )
    from core.models.sales.sales_data import ProductMTDSales, TopSalesData
    from core.models.product.product import Product
    from sqlalchemy import func
    import calendar

    try:
        data = request.get_json()
        month = data.get("month")
        channels = data.get("channels", [])
        rev_param = data.get("revision")

        if not month:
            return APIResponse.respond({"error": "month is required"}, 400)
        if not channels or not isinstance(channels, list):
            return APIResponse.respond(
                {"error": "channels must be a non-empty list"}, 400
            )

        if rev_param is None:
            revision = _get_latest_revision_for_month(month)
        else:
            try:
                revision = int(rev_param)
            except ValueError:
                revision = 0

        # Validate channels against known list
        valid_channels = [ch for ch in channels if ch in HERO_CHANNELS]
        if not valid_channels:
            return APIResponse.respond({"error": "No valid channels provided"}, 400)

        # ── Fetch progress date ──
        latest_date_row = (
            db.session.query(TopSalesData.metric_date)
            .order_by(TopSalesData.metric_date.desc())
            .first()
        )
        # Find effective target revision (fallback to highest available revision <= requested revision)
        target_rev = (
            db.session.query(func.max(HeroSKUTarget.revision))
            .filter(HeroSKUTarget.month == month, HeroSKUTarget.revision <= revision)
            .scalar()
        )
        if target_rev is None:
            target_rev = revision

        # ── Fetch targeted SKUs for this month and revision, scoped to the selected channels ──
        all_targets = (
            db.session.query(
                HeroSKUTarget.sku,
                HeroSKUTarget.channel_name,
                HeroSKUTarget.priority,
                HeroSKUTarget.inventory_qty,
                HeroSKUTarget.sales_qty,
                HeroSKUTarget.asp,
            )
            .filter(
                HeroSKUTarget.month == month,
                HeroSKUTarget.revision == target_rev,
                HeroSKUTarget.channel_name.in_(valid_channels),
            )
            .all()
        )
        # Build: sku -> channel -> { priority, inventory_qty, sales_qty }
        # channel_targets: channel -> sku -> same data (avoids re-scanning target_map per channel below)
        target_map = {}
        channel_targets = {}
        for t in all_targets:
            if t.sku not in target_map:
                target_map[t.sku] = {}
            entry = {
                "priority": t.priority.name if t.priority else "NORMAL",
                "inventory_qty": float(t.inventory_qty or 0),
                "sales_qty": float(t.sales_qty or 0),
                "asp": float(t.asp or 0),
            }
            target_map[t.sku][t.channel_name] = entry
            channel_targets.setdefault(t.channel_name, {})[t.sku] = entry

        # ── Fetch MTD sales for this month, scoped to the selected channels ──
        all_mtd = (
            db.session.query(
                ProductMTDSales.sku,
                ProductMTDSales.channel_name,
                ProductMTDSales.qty_mtd,
            )
            .filter(
                ProductMTDSales.month == month,
                ProductMTDSales.channel_name.in_(valid_channels),
            )
            .all()
        )
        # Build: sku -> channel -> qty_mtd
        # channel_mtd: channel -> sku -> qty_mtd (avoids re-scanning mtd_map per channel below)
        mtd_map = {}
        channel_mtd = {}
        for m in all_mtd:
            if m.sku not in mtd_map:
                mtd_map[m.sku] = {}
            qty = float(m.qty_mtd or 0)
            mtd_map[m.sku][m.channel_name] = qty
            channel_mtd.setdefault(m.channel_name, {})[m.sku] = qty

        # ── Fetch allocation logs for this month, scoped to the selected channels ──
        all_allocs = (
            db.session.query(
                HeroSKUAllocationLog.sku,
                HeroSKUAllocationLog.channel_name,
                HeroSKUAllocationLog.allocated_qty,
                HeroSKUAllocationLog.allocated_at,
            )
            .filter(
                HeroSKUAllocationLog.month == month,
                HeroSKUAllocationLog.channel_name.in_(valid_channels),
            )
            .all()
        )
        # Build: sku -> channel -> [log, ...]
        alloc_map = {}
        for a in all_allocs:
            if a.sku not in alloc_map:
                alloc_map[a.sku] = {}
            if a.channel_name not in alloc_map[a.sku]:
                alloc_map[a.sku][a.channel_name] = []
            alloc_map[a.sku][a.channel_name].append(a)

        # ── Fetch ready dates for targeted SKUs for this month and revision ──
        from core.models.planner.hero_sku_targets import HeroSKUReadyDate

        rd_rev = (
            db.session.query(func.max(HeroSKUReadyDate.revision))
            .filter(
                HeroSKUReadyDate.month == month, HeroSKUReadyDate.revision <= revision
            )
            .scalar()
        )
        if rd_rev is None:
            rd_rev = revision

        ready_dates = (
            db.session.query(
                HeroSKUReadyDate.sku,
                HeroSKUReadyDate.channel_name,
                HeroSKUReadyDate.ready_by_date,
            )
            .filter(
                HeroSKUReadyDate.month == month,
                HeroSKUReadyDate.revision == rd_rev,
                HeroSKUReadyDate.channel_name.in_(valid_channels),
            )
            .all()
        )
        ready_date_map = {
            (rd.sku, rd.channel_name): (
                rd.ready_by_date.strftime("%d-%m-%Y") if rd.ready_by_date else "—"
            )
            for rd in ready_dates
        }

        # ── Collect all SKUs we need product info for ──
        all_skus = set()
        for sku in target_map:
            all_skus.add(sku)
        for sku in mtd_map:
            all_skus.add(sku)

        # ── Fetch product details ──
        products = (
            db.session.query(Product.sku, Product.name, Product.available_stock)
            .filter(Product.sku.in_(list(all_skus)))
            .all()
        )
        product_name_map = {p.sku: p.name for p in products}
        product_stock_map = {p.sku: (p.available_stock or 0) for p in products}

        # ── Time-weighted allocation & sales % (matching frontend logic) ──
        y, mo = [int(x) for x in month.split("-")]
        _, total_days = calendar.monthrange(y, mo)

        date_to_use = (
            latest_date_row[0]
            if latest_date_row
            else datetime.now(pytz.timezone("Asia/Kolkata")).date()
        )
        is_current_month = date_to_use.year == y and date_to_use.month == mo
        progress_day = date_to_use.day if is_current_month else total_days

        # Format the subtitle to show the actual date used for calculations
        if is_current_month:
            progress_date_str = date_to_use.strftime("%d %b %Y")
        else:
            # For past months, we use the last day of that month
            progress_date_str = datetime(y, mo, total_days).strftime("%d %b %Y")

        def _calc_alloc_pct(sku, channel, alloc_target, actual_fallback):
            logs = alloc_map.get(sku, {}).get(channel, [])
            has_logs = bool(logs)

            if alloc_target <= 0:
                has_actual_alloc = actual_fallback > 0 or (
                    has_logs and any(log.allocated_qty > 0 for log in logs)
                )
                return 100 if has_actual_alloc else 0

            ideal_sum = alloc_target * progress_day
            if ideal_sum <= 0:
                return 0

            weighted_sum = 0
            if has_logs:
                for log in logs:
                    qty = log.allocated_qty
                    if qty <= 0:
                        continue
                    if log.allocated_at:
                        if log.allocated_at.tzinfo is None:
                            log_date = pytz.utc.localize(log.allocated_at).astimezone(
                                pytz.timezone("Asia/Kolkata")
                            )
                        else:
                            log_date = log.allocated_at.astimezone(
                                pytz.timezone("Asia/Kolkata")
                            )
                        log_y, log_mo = log_date.year, log_date.month
                        if log_y == y and log_mo == mo:
                            log_day = log_date.day
                        elif log_y < y or (log_y == y and log_mo < mo):
                            log_day = 1
                        else:
                            log_day = progress_day

                        days_available = max(1, progress_day - log_day + 1)
                    else:
                        days_available = progress_day
                    weighted_sum += qty * days_available
            elif actual_fallback > 0:
                weighted_sum = actual_fallback * (progress_day / 2)

            return (weighted_sum / ideal_sum) * 100

        def _calc_sales_pct(mtd_sales, sales_target):
            if sales_target <= 0:
                return 100 if mtd_sales > 0 else 0
            ideal_pace = (sales_target / total_days) * progress_day
            return (mtd_sales / ideal_pace) * 100 if ideal_pace > 0 else 0

        # ── Build workbook ──
        wb = openpyxl.Workbook()
        # Remove default sheet
        wb.remove(wb.active)

        # Styles
        title_font = Font(size=14, bold=True, color="FFFFFF")
        title_fill = PatternFill(
            start_color="312E81", end_color="312E81", fill_type="solid"
        )
        subtitle_font = Font(size=10, italic=True, color="6B7280")
        header_fill = PatternFill(
            start_color="4F46E5", end_color="4F46E5", fill_type="solid"
        )
        header_font = Font(color="FFFFFF", bold=True, size=10)
        center_align = Alignment(horizontal="center", vertical="center")
        left_align = Alignment(horizontal="left", vertical="center")
        targeted_fill = PatternFill(
            start_color="F0FDF4", end_color="F0FDF4", fill_type="solid"
        )
        non_targeted_fill = PatternFill(
            start_color="FEF2F2", end_color="FEF2F2", fill_type="solid"
        )
        thin_border = Border(
            left=Side(style="thin", color="E5E7EB"),
            right=Side(style="thin", color="E5E7EB"),
            top=Side(style="thin", color="E5E7EB"),
            bottom=Side(style="thin", color="E5E7EB"),
        )
        pct_good_font = Font(color="16A34A", bold=True)
        pct_bad_font = Font(color="DC2626", bold=True)

        format_month_label = datetime(y, mo, 1).strftime("%b %Y").upper()

        headers = [
            "SKU",
            "Product Name",
            "Revision",
            "Live Stock",
            "Is Targeted",
            "Priority",
            "Target Ready Date",
            "Inv Target",
            "Allocation Qty",
            "Allocation %",
            "Target ASP",
            "Sales Target",
            "MTD Sales",
            "Sales Achievement %",
            "Inv Achievement %",
        ]

        priority_order = {"DIAMOND": 0, "HERO": 1, "NORMAL": 2}

        for ch in valid_channels:
            # Sheet name limited to 31 chars (Excel limit)
            sheet_name = ch[:31]
            ws = wb.create_sheet(title=sheet_name)

            # Row 1: Title
            ws.merge_cells(
                start_row=1, start_column=1, end_row=1, end_column=len(headers)
            )
            title_cell = ws.cell(
                row=1, column=1, value=f"{ch} — {format_month_label} (Rev {revision})"
            )
            title_cell.font = title_font
            title_cell.fill = title_fill
            title_cell.alignment = center_align

            # Row 2: Progress Date
            ws.merge_cells(
                start_row=2, start_column=1, end_row=2, end_column=len(headers)
            )
            sub_cell = ws.cell(
                row=2,
                column=1,
                value=f"Progress Date: {progress_date_str} | Revision: {revision}",
            )
            sub_cell.font = subtitle_font
            sub_cell.alignment = center_align

            # Row 3: Headers
            for col_idx, h in enumerate(headers, start=1):
                c = ws.cell(row=3, column=col_idx, value=h)
                c.fill = header_fill
                c.font = header_font
                c.alignment = center_align
                c.border = thin_border

            # ── Collect SKUs for this channel ──
            targeted_rows = []
            non_targeted_rows = []
            targeted_skus_for_ch = set()

            # 1) Targeted SKUs for this channel
            for sku, t in channel_targets.get(ch, {}).items():
                inv_target = t["inventory_qty"]
                sales_target = t["sales_qty"]
                asp_target = t["asp"]
                mtd_sales = mtd_map.get(sku, {}).get(ch, 0)

                if inv_target <= 0 and sales_target <= 0 and mtd_sales <= 0:
                    continue

                targeted_skus_for_ch.add(sku)
                alloc_logs = alloc_map.get(sku, {}).get(ch, [])
                alloc_qty = sum(a.allocated_qty for a in alloc_logs)
                alloc_pct = _calc_alloc_pct(sku, ch, inv_target, alloc_qty)

                sales_ach = _calc_sales_pct(mtd_sales, sales_target)

                inv_ach = (
                    round((alloc_qty / inv_target) * 100, 1) if inv_target > 0 else "—"
                )

                targeted_rows.append(
                    {
                        "sku": sku,
                        "name": product_name_map.get(sku, sku),
                        "revision": revision,
                        "live_stock": product_stock_map.get(sku, 0),
                        "is_targeted": "Yes",
                        "priority": t["priority"],
                        "target_ready_date": ready_date_map.get((sku, ch), "—"),
                        "inv_target": inv_target,
                        "alloc_qty": alloc_qty,
                        "alloc_pct": round(alloc_pct, 1),
                        "target_asp": asp_target,
                        "sales_target": sales_target,
                        "mtd_sales": mtd_sales,
                        "sales_ach": round(sales_ach, 1) if sales_ach != "—" else "—",
                        "inv_ach": inv_ach,
                    }
                )

            # 2) Non-targeted SKUs with sales in this channel
            for sku, mtd_sales in channel_mtd.get(ch, {}).items():
                if sku in targeted_skus_for_ch:
                    continue
                if mtd_sales <= 0:
                    continue

                non_targeted_rows.append(
                    {
                        "sku": sku,
                        "name": product_name_map.get(sku, sku),
                        "revision": revision,
                        "live_stock": product_stock_map.get(sku, 0),
                        "is_targeted": "No",
                        "priority": "—",
                        "target_ready_date": "—",
                        "inv_target": 0,
                        "alloc_qty": 0,
                        "alloc_pct": "—",
                        "target_asp": 0,
                        "sales_target": 0,
                        "mtd_sales": mtd_sales,
                        "sales_ach": round(_calc_sales_pct(mtd_sales, 0), 1),
                        "inv_ach": "—",
                    }
                )

            # Sort: targeted by priority (Diamond→Hero→Normal), then by SKU
            targeted_rows.sort(
                key=lambda r: (priority_order.get(r["priority"], 99), r["sku"])
            )
            # Non-targeted: by MTD Sales descending
            non_targeted_rows.sort(key=lambda r: r["mtd_sales"], reverse=True)

            all_rows = targeted_rows + non_targeted_rows

            col_widths = {
                col_idx: len(h) + 2 for col_idx, h in enumerate(headers, start=1)
            }

            # Write data rows starting at row 4
            for r_idx, row_data in enumerate(all_rows, start=4):
                values = [
                    row_data["sku"],
                    row_data["name"],
                    row_data["revision"],
                    row_data["live_stock"],
                    row_data["is_targeted"],
                    row_data["priority"],
                    row_data["target_ready_date"],
                    row_data["inv_target"],
                    row_data["alloc_qty"],
                    row_data["alloc_pct"],
                    row_data["target_asp"],
                    row_data["sales_target"],
                    row_data["mtd_sales"],
                    row_data["sales_ach"],
                    row_data["inv_ach"],
                ]

                row_fill = (
                    targeted_fill
                    if row_data["is_targeted"] == "Yes"
                    else non_targeted_fill
                )

                for c_idx, val in enumerate(values, start=1):
                    cell = ws.cell(row=r_idx, column=c_idx, value=val)
                    cell.border = thin_border
                    cell.fill = row_fill

                    if c_idx <= 2:
                        cell.alignment = left_align
                    else:
                        cell.alignment = center_align

                    # Color-code percentages
                    if c_idx in (8, 11, 12) and isinstance(val, (int, float)):
                        cell.font = pct_good_font if val >= 100 else pct_bad_font

                    # Track max column width
                    col_widths[c_idx] = max(col_widths[c_idx], len(str(val)) + 2)

            # Apply column widths
            for col_idx, max_len in col_widths.items():
                ws.column_dimensions[
                    openpyxl.utils.get_column_letter(col_idx)
                ].width = min(max_len, 40)

        # ── Save and return ──
        out = BytesIO()
        wb.save(out)
        out.seek(0)

        filename = f"Hero_Channel_Report_{month}.xlsx"

        return send_file(
            out,
            as_attachment=True,
            download_name=filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


# ── CRON /hero/planning/cron/monthly-report ───────────────────────────────────


@hero_planner_bp.route("/planning/cron/monthly-report", methods=["POST"])
@api_key_or_jwt_required
def monthly_report_cron(*args, **kwargs):
    """
    1. Authenticate using API_KEY header or JWT token.
    2. Takes snapshot for Next Month + Future Month targeted SKUs (or explicitly requested ?month=YYYY-MM).
    3. Rebuilds HeroAllocationBucket.
    4. Generates an XLSX Report and optionally emails it.
    """
    import os
    import datetime
    import openpyxl
    from openpyxl.styles import Font, Alignment, PatternFill
    from dateutil.relativedelta import relativedelta
    from io import BytesIO
    from core.models.planner.hero_sku_targets import (
        HeroSKUTarget,
        HeroMonthlySnapshot,
        HeroAllocationBucket,
        HeroSKUAllocationLog,
        HERO_CHANNELS,
    )
    from core.models.product.product import Product
    from core.models.sales.sales_data import ProductMTDSales
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.mr import MR
    from core.models.procurement.pr import PR
    from core.models.product.product import ProductProcurementType, ProcurementType
    from core.models.product.BOMMaterial import BOMMaterial
    from core.models.product.bombing import ProductBOM, ProductBombing
    from core.libs import helpers
    from sqlalchemy import func
    import calendar
    import pytz

    try:
        now = datetime.datetime.now(pytz.timezone("Asia/Kolkata"))
        current_month_str = now.strftime("%Y-%m")

        req_json = request.get_json(silent=True) or {} if request.is_json else {}
        param_month = request.args.get("month") or req_json.get("month")

        if param_month:
            target_month_str = param_month
            next_month_str = param_month
        else:
            target_month_str = current_month_str
            next_month_date = now + relativedelta(months=1)
            next_month_str = next_month_date.strftime("%Y-%m")

        # 1. Find Targeted Component SKUs (Next Month + Future)
        trackable_skus = _get_targeted_component_skus(min_month_str=next_month_str)

        # Wipe out existing HeroAllocationBucket (Cron rebuilds it from scratch)
        db.session.query(HeroAllocationBucket).delete()

        # 2. Process Component SKUs from DB
        # Batch-load stock for all trackable skus (was one Product query per sku).
        from sqlalchemy.orm import load_only

        stock_by_sku = {
            p.sku: p.available_stock
            for p in Product.query.filter(Product.sku.in_(list(trackable_skus)))
            .options(load_only(Product.sku, Product.available_stock))
            .all()
        }
        for sku in trackable_skus:
            live_qty = float(stock_by_sku.get(sku) or 0.0)

            # Upsert Snapshot for NEXT MONTH
            snap = HeroMonthlySnapshot.query.filter_by(
                sku=sku, month=next_month_str
            ).first()
            if not snap:
                snap = HeroMonthlySnapshot(
                    sku=sku, month=next_month_str, captured_stock=live_qty
                )
                db.session.add(snap)
            else:
                snap.captured_stock = live_qty
                snap.captured_at = helpers.get_ist_now_aware()

            # Calculate Reserved Qty (Next month onwards).
            # Only target allocations reserve stock — pendency is deliberately
            # not counted, so order-level reservations no longer hold qty back
            # from the unallocated bucket.
            future_allocs = HeroSKUAllocationLog.query.filter(
                HeroSKUAllocationLog.sku == sku,
                HeroSKUAllocationLog.month >= next_month_str,
            ).all()
            total_reserved = sum([a.allocated_qty for a in future_allocs])

            deficit = total_reserved - live_qty

            bucket = HeroAllocationBucket.query.filter_by(sku=sku).first()

            if deficit > 0:
                # Oversold: Deficit exists
                if bucket:
                    bucket.unallocated_qty = 0.0
                    bucket.month = next_month_str

                # Auto-deduct from most future month allocations
                future_allocs_sorted = sorted(
                    future_allocs, key=lambda x: x.month, reverse=True
                )
                rem_deficit = deficit
                for fa in future_allocs_sorted:
                    if rem_deficit <= 0:
                        break
                    if fa.allocated_qty <= rem_deficit:
                        rem_deficit -= fa.allocated_qty
                        db.session.delete(fa)
                    else:
                        fa.allocated_qty -= rem_deficit
                        fa.remarks = f"{fa.remarks or ''}\nAuto-deducted {rem_deficit} due to over-selling (Snapshot)".strip()
                        rem_deficit = 0
            else:
                # Normal or Undersold
                new_unallocated = live_qty - total_reserved
                if not bucket:
                    bucket = HeroAllocationBucket(
                        sku=sku,
                        month=next_month_str,
                        unallocated_qty=new_unallocated,
                    )
                    db.session.add(bucket)
                else:
                    bucket.unallocated_qty = new_unallocated
                    bucket.month = next_month_str

        db.session.commit()

        # 2.5 Snapshot all BOM components, semi-finished goods, packaging, and raw materials
        try:
            from core.models.product.product import TypeEnum

            all_target_and_bom_skus = _get_all_targeted_and_bom_skus(
                min_month_str=next_month_str
            )
            comp_and_rm_skus = [
                s for s in all_target_and_bom_skus if s not in trackable_skus
            ]
            if comp_and_rm_skus:
                comp_prods = Product.query.filter(
                    Product.sku.in_(comp_and_rm_skus)
                ).all()
                non_fg_pids = [
                    p.id
                    for p in comp_prods
                    if p.type != TypeEnum.finished_goods and p.id
                ]
                godown_totals, _ = _fetch_positive_godown_stock_by_product_ids(
                    non_fg_pids
                )

                for cp in comp_prods:
                    if cp.type == TypeEnum.finished_goods:
                        c_live_qty = float(cp.available_stock or 0.0)
                    else:
                        c_live_qty = float(godown_totals.get(cp.id, 0.0))

                    c_snap = HeroMonthlySnapshot.query.filter_by(
                        sku=cp.sku, month=next_month_str
                    ).first()
                    if not c_snap:
                        c_snap = HeroMonthlySnapshot(
                            sku=cp.sku,
                            month=next_month_str,
                            captured_stock=max(0.0, c_live_qty),
                        )
                        db.session.add(c_snap)
                    else:
                        c_snap.captured_stock = max(0.0, c_live_qty)
                        c_snap.captured_at = helpers.get_ist_now_aware()

                db.session.commit()
        except Exception as ex_snap:
            print(
                f"Error snapshotting BOM components in monthly_report_cron: {ex_snap}"
            )
        from core.libs.helpers import send_approval_mail_async
        from flask import current_app

        # Build Report Data. Both queries are scoped to each month's latest
        # revision, locked or not, so the report matches what the planner sees.
        report_subq = _latest_rev_subquery()

        # A) Fetch SKUs targeted in Target Month
        tm_targets = (
            db.session.query(HeroSKUTarget)
            .join(
                report_subq,
                (HeroSKUTarget.month == report_subq.c.sub_month)
                & (HeroSKUTarget.revision == report_subq.c.max_rev),
            )
            .filter(HeroSKUTarget.month == target_month_str)
            .all()
        )
        target_skus = set(t.sku for t in tm_targets)

        # B) Fetch SKUs targeted in Future Months (for "New SKU" logic and pipeline)
        fm_targets = (
            db.session.query(HeroSKUTarget)
            .join(
                report_subq,
                (HeroSKUTarget.month == report_subq.c.sub_month)
                & (HeroSKUTarget.revision == report_subq.c.max_rev),
            )
            .filter(HeroSKUTarget.month >= next_month_str)
            .all()
        )
        for t in fm_targets:
            target_skus.add(t.sku)

        target_skus_list = list(target_skus)
        products = (
            db.session.query(Product).filter(Product.sku.in_(target_skus_list)).all()
        )
        product_map = {p.sku: p for p in products}

        product_id_to_sku = {p.id: p.sku for p in products}
        product_ids = list(product_id_to_sku.keys())

        proc_types = (
            db.session.query(ProductProcurementType.product_id, ProcurementType.name)
            .join(
                ProcurementType,
                ProductProcurementType.procurement_type_id == ProcurementType.id,
            )
            .filter(ProductProcurementType.product_id.in_(product_ids))
            .all()
        )
        sku_proc_types = {}
        for pt in proc_types:
            sku_ = product_id_to_sku[pt.product_id]
            if sku_ not in sku_proc_types:
                sku_proc_types[sku_] = []
            sku_proc_types[sku_].append(pt.name)

        inhouse_product_ids = []
        for p_id, sku_ in product_id_to_sku.items():
            p_types = sku_proc_types.get(sku_, [])
            if any(t.lower() == "in-house" for t in p_types):
                inhouse_product_ids.append(p_id)

        # Check BOMs
        bom_exists_map = {}
        if inhouse_product_ids:
            bom_mat_query = (
                db.session.query(BOMMaterial.parent_id)
                .filter(BOMMaterial.parent_id.in_(inhouse_product_ids))
                .distinct()
                .all()
            )
            for r in bom_mat_query:
                bom_exists_map[r[0]] = True

            remaining_ids = [
                pid for pid in inhouse_product_ids if pid not in bom_exists_map
            ]
            if remaining_ids:
                prod_bom_query = (
                    db.session.query(ProductBOM.parent_id)
                    .filter(ProductBOM.parent_id.in_(remaining_ids))
                    .distinct()
                    .all()
                )
                for r in prod_bom_query:
                    bom_exists_map[r[0]] = True

            remaining_ids = [
                pid for pid in inhouse_product_ids if pid not in bom_exists_map
            ]
            if remaining_ids:
                prod_bombing_query = (
                    db.session.query(ProductBombing.product_id)
                    .filter(ProductBombing.product_id.in_(remaining_ids))
                    .distinct()
                    .all()
                )
                for r in prod_bombing_query:
                    bom_exists_map[r[0]] = True

        # Prepare lookup maps
        # 1. Target Month Targets
        tm_map = {}  # sku -> channel -> data
        for t in tm_targets:
            if t.sku not in tm_map:
                tm_map[t.sku] = {}
            tm_map[t.sku][t.channel_name] = {
                "priority": t.priority.name if t.priority else "NORMAL",
                "inventory_qty": t.inventory_qty,
                "sales_target": t.sales_qty,
            }

        # 2. MTD Sales for Target Month
        mtd_sales = (
            db.session.query(ProductMTDSales)
            .filter(
                ProductMTDSales.month == target_month_str,
                ProductMTDSales.sku.in_(target_skus_list),
            )
            .all()
        )
        mtd_map = {}
        for m in mtd_sales:
            if m.sku not in mtd_map:
                mtd_map[m.sku] = {}
            mtd_map[m.sku][m.channel_name] = m.qty_mtd or 0

        def format_month(yyyy_mm):
            try:
                import datetime

                y, m = yyyy_mm.split("-")
                return datetime.date(int(y), int(m), 1).strftime("%b %Y").upper()
            except:
                return yyyy_mm

        # 3. Allocations for Target Month
        from core.models.user.user import User

        allocs = (
            db.session.query(HeroSKUAllocationLog, User.email.label("user_name"))
            .outerjoin(User, HeroSKUAllocationLog.allocated_by == User.id)
            .filter(
                HeroSKUAllocationLog.month == target_month_str,
                HeroSKUAllocationLog.sku.in_(target_skus_list),
            )
            .all()
        )
        alloc_map = {}
        alloc_logs_data = []  # For the Allocation Logs sheet

        y, mo = [int(x) for x in target_month_str.split("-")]
        _, total_days = calendar.monthrange(y, mo)

        for a, user_name in allocs:
            if a.sku not in alloc_map:
                alloc_map[a.sku] = {}
            if a.channel_name not in alloc_map[a.sku]:
                alloc_map[a.sku][a.channel_name] = []
            alloc_map[a.sku][a.channel_name].append(a)

            # Save for logs sheet
            alloc_logs_data.append(
                {
                    "SKU": a.sku,
                    "Channel": a.channel_name,
                    "Month": a.month,
                    "Allocated Qty": a.allocated_qty,
                    "Allocated At": (
                        a.allocated_at.strftime("%Y-%m-%d %H:%M:%S")
                        if a.allocated_at
                        else ""
                    ),
                    "Allocated By": user_name or "System",
                }
            )

        # 4. Locked status
        locks = db.session.query(HeroMonthLock.month).all()
        locked_months = set(l.month for l in locks)

        # 5. Future targets
        fm_map = {}  # sku -> month -> channel -> {inv, sales}
        future_months_set = set()
        for t in fm_targets:
            if t.sku not in fm_map:
                fm_map[t.sku] = {}
            if t.month not in fm_map[t.sku]:
                fm_map[t.sku][t.month] = {}
            if t.channel_name not in fm_map[t.sku][t.month]:
                fm_map[t.sku][t.month][t.channel_name] = {"inv": 0, "sales": 0}

            fm_map[t.sku][t.month][t.channel_name]["inv"] += t.inventory_qty
            fm_map[t.sku][t.month][t.channel_name]["sales"] += t.sales_qty
            future_months_set.add(t.month)

        future_months_list = sorted(list(future_months_set))

        # 6. Pipeline: PR Raised + Open PO
        open_po_query = (
            db.session.query(
                OpenPurchaseOrder.item_name,
                func.sum(OpenPurchaseOrder.balance_quantity).label("open_po_qty"),
            )
            .filter(
                OpenPurchaseOrder.item_name.in_(target_skus_list),
                OpenPurchaseOrder.is_open == True,
            )
            .group_by(OpenPurchaseOrder.item_name)
            .all()
        )
        po_map = {r.item_name: float(r.open_po_qty or 0) for r in open_po_query}

        product_id_to_sku = {p.id: p.sku for p in products}
        product_ids = list(product_id_to_sku.keys())
        pr_pending_query = (
            db.session.query(
                SkuPRBifurcation.skuid,
                func.sum(SkuPRBifurcation.qty).label("pr_pending_qty"),
            )
            .outerjoin(MR, SkuPRBifurcation.mrid == MR.id)
            .join(PR, SkuPRBifurcation.prid == PR.id)
            .filter(SkuPRBifurcation.skuid.in_(product_ids))
            .filter((SkuPRBifurcation.mrid == None) | (MR.po_drive_id == None))
            .filter(PR.is_new == True)
            .group_by(SkuPRBifurcation.skuid)
            .all()
        )

        pr_map = {
            product_id_to_sku.get(r.skuid): float(r.pr_pending_qty or 0)
            for r in pr_pending_query
            if product_id_to_sku.get(r.skuid)
        }

        # Tickets Pipeline (In-House)
        try:
            from core.models.Project.Ticket import Ticket
            from core.models.Project.Ticket_sku import TicketSku

            tickets_query = (
                db.session.query(
                    TicketSku.sku_id,
                    func.sum(
                        TicketSku.qty - func.coalesce(TicketSku.completion_qty, 0)
                    ).label("ticket_pending_qty"),
                )
                .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
                .filter(Ticket.ticket_type == "Inventory")
                .filter(Ticket.assigned_department == "Production")
                .filter(Ticket.status != "Completed")
                .filter(Ticket.status != "Cancelled")
                .filter(TicketSku.sku_id.in_(product_ids))
                .group_by(TicketSku.sku_id)
                .all()
            )

            ticket_map = {
                product_id_to_sku.get(r.sku_id): max(
                    0, float(r.ticket_pending_qty or 0)
                )
                for r in tickets_query
                if product_id_to_sku.get(r.sku_id)
            }
        except Exception as e:
            print("Failed to fetch tickets pipeline for report:", e)
            ticket_map = {}

        # 7. Planned Qty (Not Raised) — plans have been deprecated
        planned_map = {}

        # Build Rows
        def _get_alloc_pct(sku, channel, alloc_target):
            if alloc_target <= 0:
                return 0
            ideal_sum = alloc_target * total_days
            weighted_sum = 0
            logs = alloc_map.get(sku, {}).get(channel, [])
            for log in logs:
                qty = log.allocated_qty
                if qty <= 0:
                    continue
                if log.allocated_at:
                    if log.allocated_at.tzinfo is None:
                        log_date = pytz.utc.localize(log.allocated_at).astimezone(
                            pytz.timezone("Asia/Kolkata")
                        )
                    else:
                        log_date = log.allocated_at.astimezone(
                            pytz.timezone("Asia/Kolkata")
                        )
                    log_y, log_mo = log_date.year, log_date.month
                    if log_y < y or (log_y == y and log_mo < mo):
                        active_days = total_days
                    elif log_y == y and log_mo == mo:
                        active_days = max(0, total_days - log_date.day + 1)
                    else:
                        active_days = 0
                else:
                    active_days = total_days
                weighted_sum += qty * active_days

            return min(100, (weighted_sum / ideal_sum) * 100) if ideal_sum > 0 else 0

        individual_rows = []
        bundle_rows = []

        for sku in target_skus_list:
            prod = product_map.get(sku)
            if not prod:
                continue

            row = {}

            p_types = sku_proc_types.get(sku, [])
            proc_type_str = ", ".join(p_types) if p_types else "Procured"
            is_inhouse = any(t.lower() == "in-house" for t in p_types)
            bom_str = ""
            if is_inhouse:
                bom_str = "Yes" if bom_exists_map.get(prod.id) else "No"

            sku_info = {
                "SKU": sku,
                "Product Name": prod.name,
                "Procurement Type": proc_type_str,
            }
            if is_inhouse:
                sku_info["Is BOM exists?"] = bom_str

            row["DETAILS"] = {"SKU Info": sku_info}

            tm_sku_data = tm_map.get(sku, {})
            total_inv = 0
            total_sales_target = 0
            total_sales_done = 0
            total_alloc_pct_sum = 0
            total_inv_for_alloc = 0

            current_month_key = f"CURRENT: {format_month(target_month_str)}"
            row[current_month_key] = {}

            for ch in HERO_CHANNELS:
                ch_data = tm_sku_data.get(ch, {})
                inv = ch_data.get("inventory_qty", 0)
                st = ch_data.get("sales_target", 0)
                sd = mtd_map.get(sku, {}).get(ch, 0)

                alloc_pct = _get_alloc_pct(sku, ch, inv)

                total_inv += inv
                total_sales_target += st
                total_sales_done += sd

                if inv > 0:
                    total_alloc_pct_sum += alloc_pct * inv
                    total_inv_for_alloc += inv

                row[current_month_key][ch] = {
                    "Priority": ch_data.get("priority", "NORMAL"),
                    "Inventory Req. Qty": inv,
                    "Allocation %": round(alloc_pct, 1),
                    "Sales Target": st,
                    "Monthly Sales": sd,
                }

            total_alloc_pct = (
                (total_alloc_pct_sum / total_inv_for_alloc)
                if total_inv_for_alloc > 0
                else 0
            )
            row[current_month_key]["Totals"] = {
                "Total Inventory Req. Qty": total_inv,
                "Total Allocation %": round(total_alloc_pct, 1),
                "Total Sales Target": total_sales_target,
                "Total Monthly Sales": total_sales_done,
            }

            row["STOCK & PIPELINE"] = {
                "Status": {"Future Month Status": "Not Targeted"}
            }
            total_fm_inv = 0
            total_fm_sales = 0

            if sku in fm_map:
                fm_sku_data = fm_map[sku]
                row["STOCK & PIPELINE"]["Status"][
                    "Future Month Status"
                ] = f"Planned (Qty: {planned_map.get(sku, 0)})"
            else:
                fm_sku_data = {}

            for m in future_months_list:
                m_data = fm_sku_data.get(m, {})
                m_inv_total = 0
                m_sales_total = 0

                future_key = f"FUTURE: {format_month(m)}"
                row[future_key] = {}

                for ch in HERO_CHANNELS:
                    ch_inv = m_data.get(ch, {}).get("inv", 0)
                    ch_sales = m_data.get(ch, {}).get("sales", 0)
                    m_inv_total += ch_inv
                    m_sales_total += ch_sales

                    row[future_key][ch] = {
                        "Inv Req Qty": ch_inv,
                        "Sales Tgt": ch_sales,
                    }

                row[future_key]["Totals"] = {
                    "Total Inv Req Qty": m_inv_total,
                    "Total Sales Tgt": m_sales_total,
                }

                total_fm_inv += m_inv_total
                total_fm_sales += m_sales_total

            row["FUTURE TOTALS"] = {
                "Aggregate": {
                    "Final Total Future Inventory Req": total_fm_inv,
                    "Final Total Future Sales Tgt": total_fm_sales,
                }
            }

            live_stock = prod.available_stock or 0
            if is_inhouse:
                pr_val = 0
                po_val = 0
                ticket_val = ticket_map.get(sku, 0)
                pr_display = "-"
                po_display = "-"
                ticket_display = ticket_val
            else:
                pr_val = pr_map.get(sku, 0)
                po_val = po_map.get(sku, 0)
                ticket_val = 0
                pr_display = pr_val
                po_display = po_val
                ticket_display = "-"

            total_stock_on_hand = live_stock + pr_val + po_val + ticket_val

            row["STOCK & PIPELINE"]["Stock Data"] = {
                "Current Live Stock": live_stock,
                "PR Raised Qty": pr_display,
                "Open PO Qty": po_display,
                "Ticket Pending Qty": ticket_display,
                "Total Stock On Hand": total_stock_on_hand,
            }

            net_req = max(0, total_fm_inv - total_stock_on_hand)

            tags = []
            was_targeted_tm = sku in tm_map
            was_targeted_fm = sku in fm_map

            abs_sales_pct = (
                (total_sales_done / total_sales_target * 100)
                if total_sales_target > 0
                else 0
            )

            eff_denom = total_inv * (total_alloc_pct / 100.0)
            eff_sales_pct = (total_sales_done / eff_denom * 100) if eff_denom > 0 else 0

            if not was_targeted_tm and was_targeted_fm:
                tags.append(f"New SKU (Starting Stock: {live_stock})")

            elif was_targeted_tm and not was_targeted_fm:
                if live_stock <= 0:
                    tags.append("Dropped")
                else:
                    if abs_sales_pct >= 100:
                        tags.append("Overstocked & Dropped (Over-Procured)")
                    elif total_alloc_pct >= 85:
                        tags.append(
                            f"Overstocked & Dropped (Market Failure: Sales at {round(abs_sales_pct)}%)"
                        )
                    else:
                        tags.append(
                            f"Overstocked & Dropped (Poor Allocation: {round(total_alloc_pct)}%)"
                        )

            elif was_targeted_tm and was_targeted_fm:
                if total_sales_target > 0:
                    if abs_sales_pct < 100:
                        msg = f"Underperforming (Absolute: {round(abs_sales_pct)}%, Effective: {round(eff_sales_pct)}%)"
                        if total_alloc_pct < 85:
                            msg += f" [Warning: Low Allocation at {round(total_alloc_pct)}%]"
                        tags.append(msg)
                    else:
                        tags.append(f"On Track ({round(abs_sales_pct)}%)")

            row["PLANNING & ANALYSIS"] = {
                "Net Required": {"Net Required Qty": net_req},
                "Planned": {"Planned (Not Raised)": planned_map.get(sku, 0)},
                "Analysis": {"Smart Analysis": " | ".join(tags) if tags else "N/A"},
            }

            if prod.is_bundle:
                bundle_rows.append(row)
            else:
                individual_rows.append(row)

        # Write to Excel
        wb = openpyxl.Workbook()
        ws_ind = wb.active
        ws_ind.title = "Individual SKU"
        ws_bun = wb.create_sheet("Bundle SKU")
        ws_logs = wb.create_sheet("Allocation Logs")

        header_fill = PatternFill(
            start_color="4F46E5", end_color="4F46E5", fill_type="solid"
        )
        header_font = Font(color="FFFFFF", bold=True)
        sub_header_fill = PatternFill(
            start_color="EEF2FF", end_color="EEF2FF", fill_type="solid"
        )
        sub_header_font = Font(color="000000", bold=True)
        center_align = Alignment(horizontal="center", vertical="center")

        def write_sheet(ws, data_rows):
            if not data_rows:
                return

            current_month_key = f"CURRENT: {format_month(target_month_str)}"

            top_level_keys = [
                "DETAILS",
                current_month_key,
                "STOCK & PIPELINE",
            ]
            for m in future_months_list:
                top_level_keys.append(f"FUTURE: {format_month(m)}")
            top_level_keys.append("FUTURE TOTALS")
            top_level_keys.append("PLANNING & ANALYSIS")

            col_idx = 1
            headers = []  # list of tuples (top, group, sub)

            first_row = data_rows[0]

            for top_key in top_level_keys:
                if top_key not in first_row:
                    continue

                group_dict = first_row[top_key]
                if top_key == current_month_key or top_key.startswith("FUTURE:"):
                    group_keys = HERO_CHANNELS + ["Totals"]
                else:
                    group_keys = list(group_dict.keys())

                top_start_col = col_idx

                for group_key in group_keys:
                    if group_key not in group_dict:
                        continue
                    sub_dict = group_dict[group_key]
                    sub_keys = list(sub_dict.keys())

                    group_start_col = col_idx

                    for sub_key in sub_keys:
                        headers.append((top_key, group_key, sub_key))

                        c = ws.cell(row=3, column=col_idx, value=sub_key)
                        c.fill = sub_header_fill
                        c.font = sub_header_font
                        c.alignment = center_align

                        col_idx += 1

                    span = len(sub_keys)
                    if span > 1:
                        ws.merge_cells(
                            start_row=2,
                            start_column=group_start_col,
                            end_row=2,
                            end_column=group_start_col + span - 1,
                        )
                    c = ws.cell(row=2, column=group_start_col, value=group_key)
                    c.fill = header_fill
                    c.font = header_font
                    c.alignment = center_align

                top_span = col_idx - top_start_col
                if top_span > 1:
                    ws.merge_cells(
                        start_row=1,
                        start_column=top_start_col,
                        end_row=1,
                        end_column=top_start_col + top_span - 1,
                    )
                c = ws.cell(row=1, column=top_start_col, value=top_key)
                top_fill = PatternFill(
                    start_color="312E81", end_color="312E81", fill_type="solid"
                )
                c.fill = top_fill
                c.font = header_font
                c.alignment = center_align

            for r_idx, row_data in enumerate(data_rows, start=4):
                for c_idx, (top_key, group_key, sub_key) in enumerate(headers, start=1):
                    val = row_data.get(top_key, {}).get(group_key, {}).get(sub_key, "")
                    ws.cell(row=r_idx, column=c_idx, value=val)

        write_sheet(ws_ind, individual_rows)
        write_sheet(ws_bun, bundle_rows)

        if alloc_logs_data:
            # Avoid pandas memory overhead by using openpyxl directly
            headers_logs = list(alloc_logs_data[0].keys())
            ws_logs.append(headers_logs)
            for cell in ws_logs[1]:
                cell.fill = header_fill
                cell.font = header_font
                cell.alignment = center_align

            for log in alloc_logs_data:
                ws_logs.append([log.get(h, "") for h in headers_logs])
        else:
            ws_logs.append(["No allocation logs for this month"])

        ws_logic = wb.create_sheet("Calculations & Logic")
        ws_logic.append(["Metric", "Calculation / Formula", "Explanation"])
        logic_rows = [
            [
                "Absolute Sales %",
                "(Total Monthly Sales / Total Sales Target) * 100",
                "A straightforward percentage of how much was sold vs the target for the month.",
            ],
            [
                "Allocation % (Channel)",
                "Time-Weighted calculation",
                "If allocated early in the month, counts as 100% of that allocation. If allocated on day 15 of a 30-day month, counts as 50%. Ideal sum is Target * Total Days.",
            ],
            [
                "Allocation % (Total)",
                "Weighted Average across all channels",
                "Takes each channel's Allocation % multiplied by its Inventory Req Qty, summed up, and divided by Total Inventory Req Qty.",
            ],
            [
                "Effective Sales %",
                "(Total Monthly Sales / (Total Inventory * (Allocation % / 100))) * 100",
                "Measures sales performance against the actual 'effective' stock available based on the time-weighted allocation. Shows true performance despite late stock.",
            ],
            [
                "Smart Analysis: Overstocked & Dropped",
                "Targeted in current month but NOT in future month",
                "Sub-tags indicate if it was due to over-procurement (>100% sales), market failure (good allocation but low sales), or poor allocation (stock arrived too late).",
            ],
            [
                "Smart Analysis: Underperforming",
                "Sales < 100% target and targeted in future months",
                "Also flags if low allocation was the primary driver (<85%).",
            ],
            [
                "Smart Analysis: On Track",
                "Sales >= 100% target",
                "SKU met or exceeded expectations.",
            ],
            [
                "Smart Analysis: New SKU",
                "Not targeted in current month but targeted in future",
                "Lists the starting stock level for the new product.",
            ],
        ]
        for r in logic_rows:
            ws_logic.append(r)

        for cell in ws_logic[1]:
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = center_align

        ws_logic.column_dimensions["A"].width = 35
        ws_logic.column_dimensions["B"].width = 80
        ws_logic.column_dimensions["C"].width = 100

        out = BytesIO()
        wb.save(out)
        out.seek(0)

        recipients_env = os.getenv("HERO_REPORT_RECIPIENTS", "")
        recipients = [e.strip() for e in recipients_env.split(",") if e.strip()]
        skip_email = (
            request.args.get("send_email", "").lower() in ("0", "false", "no")
            or req_json.get("send_email") is False
        )

        if recipients and not skip_email:
            subject = f"Hero SKU Monthly Report — {target_month_str}"
            html_body = f"""
            <h3>Hero SKU Monthly Report</h3>
            <p>Generated on: {now.strftime('%Y-%m-%d %H:%M:%S')}</p>
            <ul>
                <li>Target Month: {target_month_str}</li>
                <li>Snapshot Month: {next_month_str}</li>
                <li>Total Individual SKUs: {len(individual_rows)}</li>
                <li>Total Bundle SKUs: {len(bundle_rows)}</li>
            </ul>
            <p>Please find the detailed report attached.</p>
            """

            import tempfile

            tmp_path = os.path.join(
                tempfile.gettempdir(), f"Hero_SKU_Report_{target_month_str}.xlsx"
            )
            with open(tmp_path, "wb") as f:
                f.write(out.read())

            send_approval_mail_async(
                subject=subject,
                recipients=recipients,
                html_body=html_body,
                attachment_path=tmp_path,
                attachment_filename=f"Hero_SKU_Report_{target_month_str}.xlsx",
            )

        return APIResponse.respond(
            {
                "message": f"Monthly report and snapshot for {next_month_str} completed successfully",
                "target_month": target_month_str,
                "snapshot_month": next_month_str,
                "total_individual_skus": len(individual_rows),
                "total_bundle_skus": len(bundle_rows),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)
