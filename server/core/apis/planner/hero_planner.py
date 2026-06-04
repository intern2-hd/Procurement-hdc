from flask import Blueprint, request
from core import db, cache
from core.models.planner.hero_sku_targets import HeroSKUTarget, HERO_CHANNELS
from core.models.product.product import Product, TypeEnum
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
from datetime import datetime
import pytz


def _current_month():
    """Return the current month as 'YYYY-MM' in IST."""
    return datetime.now(pytz.timezone("Asia/Kolkata")).strftime("%Y-%m")


hero_planner_bp = Blueprint("hero_planner", __name__)

ALLOWED_ROLES = [1, 2, 3, 5, 7, 10]


# ── Helpers (batch upsert) ───────────────────────────────────────────────────


def _bulk_upsert_hero(payload):
    """
    Batch upsert into hero_sku_targets using PostgreSQL ON CONFLICT DO UPDATE.
    payload: list of dicts with keys: sku, channel_name, month, target_qty
    """
    if not payload:
        return
    for i in range(0, len(payload), 200):
        batch = payload[i : i + 200]
        stmt = pg_insert(HeroSKUTarget).values(batch)
        stmt = stmt.on_conflict_do_update(
            constraint="unique_hero_sku_channel_month",
            set_={"target_qty": stmt.excluded.target_qty},
        )
        db.session.execute(stmt)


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
                    "image_url": r.image_url,
                }
                for r in rows
            ]
        },
        200,
    )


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

    rows = (
        db.session.query(
            HeroSKUTarget.sku,
            HeroSKUTarget.channel_name,
            HeroSKUTarget.target_qty,
        )
        .filter(HeroSKUTarget.month == month)
        .all()
    )

    # Build a sku → {channel: qty} map
    # Sanitise target_qty: NaN / None → 0  (prevents invalid JSON output)
    sku_map: dict[str, dict] = {}
    for r in rows:
        if r.sku not in sku_map:
            sku_map[r.sku] = {ch: 0 for ch in HERO_CHANNELS}
        qty = r.target_qty
        if qty is None or (isinstance(qty, float) and math.isnan(qty)):
            qty = 0
        sku_map[r.sku][r.channel_name] = float(qty)

    if not sku_map:
        return APIResponse.respond({"skus": []}, 200)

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
        result.append(
            {
                "sku": sku,
                "name": p.name if p else sku,
                "asp": float(p.asp or 0) if p else 0,
                "image_url": p.image_url if p else None,
                "channels": channels,
            }
        )

    return APIResponse.respond({"skus": result}, 200)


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

    # Fetch ASP for all SKUs in one query
    skus = list({t["sku"] for t in targets})
    asp_map = {
        p.sku: float(p.asp or 0)
        for p in db.session.query(Product.sku, Product.asp)
        .filter(Product.sku.in_(skus))
        .all()
    }

    hero_payload = []
    mtd_payload = []

    for t in targets:
        sku = t.get("sku")
        channel = t.get("channel")
        qty = float(t.get("target_qty", 0))

        if not sku or not channel:
            continue

        hero_payload.append(
            {"sku": sku, "channel_name": channel, "month": month, "target_qty": qty}
        )

        # Sync to product_mtd_sales ONLY when there is an actual target
        if qty > 0:
            asp = asp_map.get(sku, 0)
            mtd_payload.append(
                {
                    "sku": sku,
                    "channel_name": channel,
                    "month": month,
                    "qty_mtd": 0.0,
                    "sale_amount_mtd": 0.0,
                    "target_qty": qty,
                    "target_amount": round(qty * asp, 2),
                }
            )

    try:
        _bulk_upsert_hero(hero_payload)
        _bulk_upsert_mtd(mtd_payload)
        db.session.commit()
        cache.clear()
        return APIResponse.respond({"message": "Targets saved successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── DELETE /hero/targets/<sku>/<month> ────────────────────────────────────────


@hero_planner_bp.route("/targets/<string:sku>/<string:month>", methods=["DELETE"])
@check_jwt
@role_required(ALLOWED_ROLES)
def delete_hero_sku_targets(user_id, user_role, sku, month):
    """
    Remove a SKU from the hero plan for a given month.
    Zeroes out the matching MTD target rows too.
    """
    # Guard: past months are read-only
    if month < _current_month():
        return APIResponse.respond(
            {"error": f"Month {month} is in the past and is read-only. Cannot delete."},
            400,
        )

    try:
        # Collect which channels this SKU had targets for (before deleting)
        channels_to_zero = [
            r.channel_name
            for r in db.session.query(HeroSKUTarget.channel_name)
            .filter_by(sku=sku, month=month)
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
            )
        )

        # Zero out MTD targets for these channels
        for ch in channels_to_zero:
            mtd = ProductMTDSales.query.filter_by(
                sku=sku, channel_name=ch, month=month
            ).first()
            if mtd:
                mtd.target_qty = 0
                mtd.target_amount = 0

        db.session.commit()
        cache.clear()
        return APIResponse.respond({"message": f"{sku} removed from hero plan"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


# ── GET /hero/channels ────────────────────────────────────────────────────────


@hero_planner_bp.route("/channels", methods=["GET"])
@check_jwt
@role_required(ALLOWED_ROLES)
def get_hero_channels(user_id, user_role):
    return APIResponse.respond({"channels": HERO_CHANNELS}, 200)


# ── POST /hero/targets/bulk-upload ───────────────────────────────────────

REQUIRED_COLS = {"sku", "month"}


@hero_planner_bp.route("/targets/bulk-upload", methods=["POST"])
@check_jwt
@role_required(ALLOWED_ROLES)
def bulk_upload_hero_targets(user_id, user_role):
    """
    Accept a CSV or XLSX file with columns:
        SKU | Month | Shopify | Blinkit | Amazon UAE | Nykaa | Nykaa Fashion |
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

    # Only keep channel columns that exist in the file
    channel_cols_map = {
        ch.lower(): ch for ch in HERO_CHANNELS
    }  # normalised → canonical name
    file_channel_cols = [col for col in df.columns if col in channel_cols_map]

    if not file_channel_cols:
        return APIResponse.respond(
            {
                "error": "No channel columns found. Expected at least one of: "
                + ", ".join(HERO_CHANNELS)
            },
            400,
        )

    # Pre-load ASP for all SKUs that appear in the file (single query)
    skus_in_file = df["sku"].dropna().str.strip().unique().tolist()
    asp_map = {
        p.sku: float(p.asp or 0)
        for p in db.session.query(Product.sku, Product.asp)
        .filter(Product.sku.in_(skus_in_file))
        .all()
    }

    # Pre-validate which SKUs exist in our product table
    valid_skus = set(asp_map.keys())

    saved = 0
    skipped = 0
    errors = []

    hero_payload = []
    mtd_payload = []
    past_month_skipped = 0

    # ── Phase 1: Parse & validate rows into payloads (zero DB queries) ────
    for idx, row in df.iterrows():
        sku = str(row.get("sku") or "").strip()
        month = str(row.get("month") or "").strip()

        if not sku or not month:
            skipped += 1
            continue

        # Basic month format check: YYYY-MM
        if not re.match(r"^\d{4}-\d{2}$", month):
            errors.append(
                f"Row {idx + 2}: invalid month '{month}' — use YYYY-MM format"
            )
            skipped += 1
            continue

        # Guard: skip past-month rows
        if month < _current_month():
            errors.append(
                f"Row {idx + 2}: month '{month}' is in the past — read-only, skipped"
            )
            past_month_skipped += 1
            continue

        if sku not in valid_skus:
            errors.append(f"Row {idx + 2}: SKU '{sku}' not found in products")
            skipped += 1
            continue

        asp = asp_map.get(sku, 0)
        row_had_value = False

        for col in file_channel_cols:
            channel = channel_cols_map[col]  # canonical channel name
            raw_val = str(row.get(col) or "").strip()

            # Skip blank/empty/NaN cells — never overwrite existing values
            if not raw_val or raw_val.lower() == "nan":
                continue

            try:
                qty = float(raw_val)
            except ValueError:
                errors.append(
                    f"Row {idx + 2}, channel '{channel}': "
                    f"'{raw_val}' is not a number — skipped"
                )
                continue

            # Sanitise: NaN from float conversion
            if math.isnan(qty):
                continue

            row_had_value = True
            hero_payload.append(
                {
                    "sku": sku,
                    "channel_name": channel,
                    "month": month,
                    "target_qty": qty,
                }
            )

            if qty > 0:
                mtd_payload.append(
                    {
                        "sku": sku,
                        "channel_name": channel,
                        "month": month,
                        "qty_mtd": 0.0,
                        "sale_amount_mtd": 0.0,
                        "target_qty": qty,
                        "target_amount": round(qty * asp, 2),
                    }
                )

        if row_had_value:
            saved += 1
        else:
            skipped += 1

    # ── Phase 2: Batch upsert (fast — only 2-4 SQL statements total) ─────
    try:
        _bulk_upsert_hero(hero_payload)
        _bulk_upsert_mtd(mtd_payload)
        db.session.commit()
        cache.clear()
        return APIResponse.respond(
            {
                "message": f"Bulk upload complete: {saved} saved, {skipped} skipped"
                + (
                    f", {past_month_skipped} past-month rows ignored"
                    if past_month_skipped
                    else ""
                )
                + ".",
                "saved": saved,
                "skipped": skipped,
                "past_month_skipped": past_month_skipped,
                "errors": errors[:20],
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)
