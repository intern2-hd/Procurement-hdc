from flask import Blueprint, request
from core import db, cache
from core.models.planner.hero_sku_targets import HeroSKUTarget, HERO_CHANNELS
from core.models.product.product import Product, TypeEnum
from core.models.sales.sales_data import ProductMTDSales
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse
import pandas as pd
import io

hero_planner_bp = Blueprint("hero_planner", __name__)

ALLOWED_ROLES = [1, 2, 3, 5, 7, 10]


# ── Helpers ──────────────────────────────────────────────────────────────────


def _upsert_mtd(sku, channel, month, target_qty, asp):
    """Upsert target_qty and target_amount into product_mtd_sales."""
    target_amount = round((target_qty or 0) * (asp or 0), 2)
    existing = ProductMTDSales.query.filter_by(
        sku=sku, channel_name=channel, month=month
    ).first()
    if existing:
        existing.target_qty = target_qty
        existing.target_amount = target_amount
    else:
        db.session.add(
            ProductMTDSales(
                sku=sku,
                channel_name=channel,
                month=month,
                qty_mtd=0.0,
                sale_amount_mtd=0.0,
                target_qty=target_qty,
                target_amount=target_amount,
            )
        )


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
        [
            {
                "sku": r.sku,
                "name": r.name,
                "asp": float(r.asp or 0),
                "image_url": r.image_url,
            }
            for r in rows
        ],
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
    sku_map: dict[str, dict] = {}
    for r in rows:
        if r.sku not in sku_map:
            sku_map[r.sku] = {ch: 0 for ch in HERO_CHANNELS}
        sku_map[r.sku][r.channel_name] = r.target_qty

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
    Upsert hero targets for a month.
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

    # Fetch ASP for all SKUs in one query
    skus = list({t["sku"] for t in targets})
    asp_map = {
        p.sku: float(p.asp or 0)
        for p in db.session.query(Product.sku, Product.asp)
        .filter(Product.sku.in_(skus))
        .all()
    }

    try:
        for t in targets:
            sku = t.get("sku")
            channel = t.get("channel")
            qty = float(t.get("target_qty", 0))

            if not sku or not channel:
                continue

            # 1. Upsert hero_sku_targets (always — stores the planned qty even if 0)
            existing = HeroSKUTarget.query.filter_by(
                sku=sku, channel_name=channel, month=month
            ).first()
            if existing:
                existing.target_qty = qty
            else:
                db.session.add(
                    HeroSKUTarget(
                        sku=sku, channel_name=channel, month=month, target_qty=qty
                    )
                )

            # 2. Sync to product_mtd_sales ONLY when there is an actual target
            if qty > 0:
                _upsert_mtd(sku, channel, month, qty, asp_map.get(sku, 0))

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
    try:
        rows = HeroSKUTarget.query.filter_by(sku=sku, month=month).all()
        channels_to_zero = [r.channel_name for r in rows]
        for r in rows:
            db.session.delete(r)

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
    Only rows with at least one channel qty > 0 are synced to product_mtd_sales.
    Returns a summary: { saved: N, skipped: N, errors: [...] }.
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

    # Pre-load ASP for all SKUs that appear in the file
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

    try:
        for idx, row in df.iterrows():
            sku = str(row.get("sku") or "").strip()
            month = str(row.get("month") or "").strip()

            if not sku or not month:
                skipped += 1
                continue

            # Basic month format check: YYYY-MM
            import re

            if not re.match(r"^\d{4}-\d{2}$", month):
                errors.append(
                    f"Row {idx + 2}: invalid month '{month}' — use YYYY-MM format"
                )
                skipped += 1
                continue

            if sku not in valid_skus:
                errors.append(f"Row {idx + 2}: SKU '{sku}' not found in products")
                skipped += 1
                continue

            asp = asp_map.get(sku, 0)

            for col in file_channel_cols:
                channel = channel_cols_map[col]  # canonical channel name
                raw_val = str(row.get(col) or "").strip()

                # ── KEY RULE: skip blank/empty cells entirely ──────────────
                # If the person left this cell blank it means they didn't
                # intend to set a target for that channel. We never overwrite
                # an existing value with 0 just because the column was absent
                # or empty in their sheet. Only a real number triggers an update.
                if not raw_val:
                    continue

                try:
                    qty = float(raw_val)
                except ValueError:
                    errors.append(
                        f"Row {idx + 2}, channel '{channel}': '{raw_val}' is not a number — skipped"
                    )
                    continue

                # Upsert hero_sku_targets (only when a value was provided)
                existing = HeroSKUTarget.query.filter_by(
                    sku=sku, channel_name=channel, month=month
                ).first()
                if existing:
                    existing.target_qty = qty
                else:
                    db.session.add(
                        HeroSKUTarget(
                            sku=sku,
                            channel_name=channel,
                            month=month,
                            target_qty=qty,
                        )
                    )

                # Sync to MTD only when there is a real (> 0) target
                if qty > 0:
                    _upsert_mtd(sku, channel, month, qty, asp)

            saved += 1

        db.session.commit()
        cache.clear()
        return APIResponse.respond(
            {
                "message": f"Bulk upload complete: {saved} SKU-month rows saved, {skipped} skipped.",
                "saved": saved,
                "skipped": skipped,
                "errors": errors[:20],  # cap error list
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)
