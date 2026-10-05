"""
carton_packaging.py
===================
Universal Carton Packaging API
Mounted at: /project/carton

Endpoints
---------
GET  /items/<ticket_id>?channel=<channel>   — Fetch PO items normalised for any channel
GET  /cartons/<ticket_id>                   — List generated cartons for a ticket
POST /cartons/<ticket_id>                   — Create a new carton
POST /scan/<ticket_id>                      — Mark a carton as scanned
DELETE /cartons/<carton_id>                 — Delete a carton
"""

from flask import Blueprint, request
from sqlalchemy.orm import joinedload
from sqlalchemy.exc import IntegrityError

from core import app, db
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.libs.helpers import get_ist_now
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Ticket_carton import TicketCarton
from core.models.Project.Ticket_carton_item import TicketCartonItem
from core.models.product.product import Product


carton_packaging_resources = Blueprint("carton_packaging_resources", __name__)


# ---------------------------------------------------------------------------
# Helper: normalise items from different channel tables to a unified shape
# ---------------------------------------------------------------------------

def _items_for_blinkit(ticket_id: int) -> list:
    """Return PO items from BlinkitFileItem for a given ticket."""
    from core.models.Project.Blinkit_file import BlinkitFile, BlinkitFileItem
    from sqlalchemy.orm import joinedload as jl

    file_record = BlinkitFile.query.filter_by(ticket_id=ticket_id).first()
    if not file_record:
        return []

    items = (
        BlinkitFileItem.query
        .options(jl(BlinkitFileItem.product))
        .filter_by(file_id=file_record.id)
        .all()
    )

    # Build a quick map: sku_id -> TicketSku.id
    ticket_sku_map = {
        ts.sku_id: ts.id
        for ts in TicketSku.query.filter_by(ticket_id=ticket_id).all()
    }

    result = []
    for i in items:
        sku_name = i.product.sku if i.product else i.item_code
        result.append({
            "id": i.id,
            "sku_id": i.sku_id,
            "sku_name": sku_name,
            "ticket_sku_id": ticket_sku_map.get(i.sku_id),
            "qty": i.qty or 0,
            "barcode": i.barcode or (i.product.barcode if i.product else None),
            "item_code": i.item_code,
            "mrp": getattr(i, "mrp", None),
        })
    return result


def _items_for_swiggy(ticket_id: int) -> list:
    """Return PO items from SwiggyPOItem for a given ticket."""
    from core.models.Project.Swiggy_file import SwiggyPOFile, SwiggyPOItem
    from sqlalchemy.orm import joinedload as jl

    # Swiggy may have multiple files per ticket? We will just get the first one for now,
    # or get all. Blinkit uses first, Hamleys uses all. Swiggy uses first usually, let's use all to be safe.
    files = SwiggyPOFile.query.filter_by(ticket_id=ticket_id).all()
    if not files:
        return []

    file_ids = [f.id for f in files]
    items = (
        SwiggyPOItem.query
        .options(jl(SwiggyPOItem.product))
        .filter(SwiggyPOItem.file_id.in_(file_ids))
        .all()
    )

    ticket_sku_map = {
        ts.sku_id: ts.id
        for ts in TicketSku.query.filter_by(ticket_id=ticket_id).all()
    }

    # Aggregate by sku_id (sum qty across multiple Swiggy files if any)
    agg_map = {}
    for i in items:
        if not i.sku_id:
            continue
        if i.sku_id not in agg_map:
            sku_name = i.product.sku if i.product else i.item_code
            agg_map[i.sku_id] = {
                "id": i.id,
                "sku_id": i.sku_id,
                "sku_name": sku_name,
                "ticket_sku_id": ticket_sku_map.get(i.sku_id),
                "qty": 0,
                "barcode": i.product.barcode if i.product else None,
                # Use the product-level swiggy_item_code if mapped; fallback to raw PO item_code
                "item_code": (
                    getattr(i.product, "swiggy_item_code", None) or i.item_code
                ) if i.product else i.item_code,
                "mrp": i.mrp,
            }
        agg_map[i.sku_id]["qty"] += (i.qty or 0)

    return list(agg_map.values())


def _items_for_hamleys(ticket_id: int) -> list:
    """Return PO items from HamleysFileItem for a given ticket."""
    from core.models.Project.Hamleys_file import HamleysFile, HamleysFileItem
    from sqlalchemy.orm import joinedload as jl

    # Hamleys may have multiple files per ticket; merge all items
    files = HamleysFile.query.filter_by(ticket_id=ticket_id).all()
    if not files:
        return []

    file_ids = [f.id for f in files]
    items = (
        HamleysFileItem.query
        .options(jl(HamleysFileItem.product))
        .filter(HamleysFileItem.file_id.in_(file_ids))
        .all()
    )

    ticket_sku_map = {
        ts.sku_id: ts.id
        for ts in TicketSku.query.filter_by(ticket_id=ticket_id).all()
    }

    # Aggregate by sku_id (sum qty across multiple Hamleys files)
    aggregated: dict = {}
    for i in items:
        sku_id = i.sku_id
        if sku_id not in aggregated:
            sku_name = i.product.sku if i.product else (i.article_no or i.ean_code)
            barcode = i.product.barcode if i.product else i.ean_code
            aggregated[sku_id] = {
                "id": i.id,  # use first encountered id
                "sku_id": sku_id,
                "sku_name": sku_name,
                "ticket_sku_id": ticket_sku_map.get(sku_id),
                "qty": 0,
                "barcode": barcode,
                "item_code": i.article_no or i.ean_code,
                "mrp": i.mrp,
            }
        aggregated[sku_id]["qty"] += int(i.qty or 0)

    return list(aggregated.values())


def _items_for_amazon(ticket_id: int) -> list:
    """Return PO items from AmazonFBAFileItem for a given ticket."""
    from core.models.Project.Amazon_file import AmazonFBAFile, AmazonFBAFileItem
    from sqlalchemy.orm import joinedload as jl

    file_records = AmazonFBAFile.query.filter_by(ticket_id=ticket_id).all()
    if not file_records:
        return []

    file_ids = [f.id for f in file_records]
    items = (
        AmazonFBAFileItem.query
        .options(jl(AmazonFBAFileItem.product))
        .filter(AmazonFBAFileItem.file_id.in_(file_ids))
        .all()
    )

    ticket_sku_map = {
        ts.sku_id: ts.id
        for ts in TicketSku.query.filter_by(ticket_id=ticket_id).all()
    }

    result = []
    for i in items:
        sku_name = i.product.sku if i.product else i.sku
        barcode = i.product.barcode if i.product else i.barcode
        result.append({
            "id": i.id,
            "sku_id": i.sku_id,
            "sku_name": sku_name,
            "ticket_sku_id": ticket_sku_map.get(i.sku_id) if i.sku_id else None,
            "qty": i.shipped_qty or 0,
            "barcode": barcode,
            "item_code": i.fnsku or i.asin,
            "mrp": None,
        })
    return result


def _items_for_broadway(ticket_id: int) -> list:
    """Return PO items from BroadwayFileItem for a given ticket."""
    from core.models.Project.Broadway_file import BroadwayFile, BroadwayFileItem
    from sqlalchemy.orm import joinedload as jl

    files = BroadwayFile.query.filter_by(ticket_id=ticket_id).all()
    if not files:
        return []

    file_ids = [f.id for f in files]
    items = (
        BroadwayFileItem.query
        .options(jl(BroadwayFileItem.product))
        .filter(BroadwayFileItem.file_id.in_(file_ids))
        .all()
    )

    ticket_sku_map = {
        ts.sku_id: ts.id
        for ts in TicketSku.query.filter_by(ticket_id=ticket_id).all()
    }

    aggregated: dict = {}
    for i in items:
        sku_id = i.sku_id
        if sku_id not in aggregated:
            sku_name = i.product.sku if i.product else i.ean_code
            barcode = i.product.barcode if i.product else i.ean_code
            aggregated[sku_id] = {
                "id": i.id,
                "sku_id": sku_id,
                "sku_name": sku_name,
                "ticket_sku_id": ticket_sku_map.get(sku_id),
                "qty": 0,
                "barcode": barcode,
                "item_code": i.ean_code,
                "mrp": i.product.mrp if i.product else None,
            }
        aggregated[sku_id]["qty"] += int(i.qty or 0)

    return list(aggregated.values())


def _items_for_offline(ticket_id: int) -> list:
    """Return ticket SKUs directly (offline / generic channel)."""
    skus = (
        TicketSku.query
        .options(joinedload(TicketSku.sku))
        .filter_by(ticket_id=ticket_id)
        .all()
    )

    result = []
    for ts in skus:
        product = ts.sku
        result.append({
            "id": ts.id,
            "sku_id": ts.sku_id,
            "sku_name": product.sku if product else f"SKU#{ts.sku_id}",
            "ticket_sku_id": ts.id,  # for offline, id IS the ticket_sku_id
            "qty": ts.qty or 0,
            "barcode": product.barcode if product else None,
            "item_code": None,
            "mrp": product.mrp if product else None,
        })
    return result


CHANNEL_LOADERS = {
    "blinkit": _items_for_blinkit,
    "swiggy": _items_for_swiggy,
    "hamleys": _items_for_hamleys,
    "hamleys-stores": _items_for_hamleys,
    "amazon-fba": _items_for_amazon,
    "amazon_fba": _items_for_amazon,
    "broadway": _items_for_broadway,
    "offline": _items_for_offline,
    "generic": _items_for_offline,
}


# ---------------------------------------------------------------------------
# ENDPOINT: GET /items/<ticket_id>?channel=blinkit
# ---------------------------------------------------------------------------

def _get_swiggy_vinculum(ticket_id: int):
    """Return the latest SwiggyVinculumInvoice for a ticket."""
    from core.models.Project.Swiggy_file import SwiggyPOFile
    from core.models.Project.SwiggyVinculumInvoice import SwiggyVinculumInvoice

    file = (
        SwiggyPOFile.query
        .filter_by(ticket_id=ticket_id)
        .order_by(SwiggyPOFile.id.desc())
        .first()
    )
    if not file:
        return None

    vinculum = (
        SwiggyVinculumInvoice.query
        .filter_by(swiggy_file_id=file.id)
        .order_by(SwiggyVinculumInvoice.id.desc())
        .first()
    )
    if not vinculum:
        return None

    return {
        "id": vinculum.id,
        "po_number": vinculum.po_number,
        "external_order_no": vinculum.external_order_no,
        "invoice_no": vinculum.invoice_no,
    }


@carton_packaging_resources.route("/items/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def get_carton_items(user_id, user_role, ticket_id):
    """
    Return normalised PO items for any channel.
    Query param:  channel=blinkit|hamleys|amazon-fba|offline
    """
    try:
        channel = (request.args.get("channel") or "offline").lower().strip()

        loader = CHANNEL_LOADERS.get(channel)
        if not loader:
            # Fall back to offline / ticket SKUs
            loader = _items_for_offline

        items = loader(ticket_id)

        response_data = {"items": items, "channel": channel}

        # For Swiggy, also return the vinculum invoice so the frontend
        # can validate PO/invoice before printing carton labels.
        if channel == "swiggy":
            response_data["vinculum_invoice"] = _get_swiggy_vinculum(ticket_id)

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# Helper: serialise a TicketCarton to dict
# ---------------------------------------------------------------------------

def _serialise_carton(c: TicketCarton, blinkit_items_map: dict = None) -> dict:
    items_data = []
    is_blinkit = (c.barcode and c.barcode.startswith("BLK-")) or bool(blinkit_items_map)

    for i in c.items:
        sku_obj = i.ticket_sku.sku if i.ticket_sku else None

        # Default values from Product
        mrp = sku_obj.mrp if sku_obj and sku_obj.mrp is not None else ""
        item_code = sku_obj.blinkit_item_code if sku_obj and sku_obj.blinkit_item_code else ""
        barcode = sku_obj.barcode if sku_obj and sku_obj.barcode else ""

        # If it's a blinkit carton and we have blinkit items for this ticket, take MRP from Blinkit items
        if is_blinkit and blinkit_items_map:
            b_item = None
            if i.ticket_sku_id in blinkit_items_map.get("by_ticket_sku_id", {}):
                b_item = blinkit_items_map["by_ticket_sku_id"][i.ticket_sku_id]
            elif sku_obj and sku_obj.id in blinkit_items_map.get("by_sku_id", {}):
                b_item = blinkit_items_map["by_sku_id"][sku_obj.id]
            elif item_code and item_code in blinkit_items_map.get("by_item_code", {}):
                b_item = blinkit_items_map["by_item_code"][item_code]

            if b_item:
                if b_item.mrp is not None:
                    mrp = b_item.mrp
                if b_item.item_code:
                    item_code = b_item.item_code
                if b_item.barcode:
                    barcode = b_item.barcode

        items_data.append({
            "id": i.id,
            "ticket_sku_id": i.ticket_sku_id,
            "qty": i.qty,
            "sku_name": (
                sku_obj.sku
                if sku_obj
                else None
            ),
            "product_name": (
                sku_obj.name
                if sku_obj
                else ""
            ),
            "mrp": mrp,
            "barcode": barcode,
            "item_code": item_code,
            "swiggy_item_code": (
                sku_obj.swiggy_item_code
                if sku_obj
                else ""
            ),
        })
    return {
        "id": c.id,
        "barcode": c.barcode,
        "is_scanned": c.is_scanned,
        "scanned_at": (
            c.scanned_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
            if c.scanned_at else None
        ),
        "created_at": (
            c.created_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
            if c.created_at else None
        ),
        "items": items_data,
    }


# ---------------------------------------------------------------------------
# ENDPOINT: GET /cartons/<ticket_id>
# ---------------------------------------------------------------------------

@carton_packaging_resources.route("/cartons/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def get_cartons(user_id, user_role, ticket_id):
    """List all cartons for a ticket (channel-agnostic)."""
    try:
        cartons = (
            TicketCarton.query
            .filter_by(ticket_id=ticket_id)
            .options(
                joinedload(TicketCarton.items)
                .joinedload(TicketCartonItem.ticket_sku)
                .joinedload(TicketSku.sku)
            )
            .order_by(TicketCarton.id.asc())
            .all()
        )

        from core.models.Project.Blinkit_file import BlinkitFile, BlinkitFileItem
        blinkit_files = BlinkitFile.query.filter_by(ticket_id=ticket_id).all()
        blinkit_items_map = {}
        if blinkit_files:
            file_ids = [f.id for f in blinkit_files]
            b_items = BlinkitFileItem.query.filter(BlinkitFileItem.file_id.in_(file_ids)).all()
            ticket_skus = TicketSku.query.filter_by(ticket_id=ticket_id).all()
            sku_to_tsku = {ts.sku_id: ts.id for ts in ticket_skus}

            by_ticket_sku_id = {}
            by_sku_id = {}
            by_item_code = {}
            for bi in b_items:
                if bi.sku_id:
                    by_sku_id[bi.sku_id] = bi
                    if bi.sku_id in sku_to_tsku:
                        by_ticket_sku_id[sku_to_tsku[bi.sku_id]] = bi
                if bi.item_code:
                    by_item_code[bi.item_code] = bi

            blinkit_items_map = {
                "by_ticket_sku_id": by_ticket_sku_id,
                "by_sku_id": by_sku_id,
                "by_item_code": by_item_code,
            }

        result = [_serialise_carton(c, blinkit_items_map) for c in cartons]
        return APIResponse.respond({"data": result}, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


# ---------------------------------------------------------------------------
# ENDPOINT: POST /cartons/<ticket_id>
# ---------------------------------------------------------------------------

@carton_packaging_resources.route("/cartons/<int:ticket_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def create_carton(user_id, user_role, ticket_id):
    """
    Create a new carton for a ticket.
    Body: { "items": [{ "ticket_sku_id": int, "sku_id": int, "qty": int }], "channel": str }
    """
    try:
        data = request.get_json()
        items = data.get("items", [])
        channel = (data.get("channel") or "generic").lower()

        if not items:
            return APIResponse.respond(
                {"message": "Items are required to create a carton"}, 400
            )

        # Barcode prefix based on channel
        channel_prefix_map = {
            "blinkit": "BLK",
            "swiggy": "SWG",
            "hamleys": "HML",
            "hamleys-stores": "HML",
            "amazon-fba": "AMZ",
            "amazon_fba": "AMZ",
            "offline": "BOX",
            "generic": "BOX",
        }
        prefix = channel_prefix_map.get(channel, "BOX")

        new_carton = None
        barcode_str = None
        for attempt in range(5):
            existing_cartons = TicketCarton.query.filter_by(ticket_id=ticket_id).all()
            existing_barcodes = {c.barcode for c in existing_cartons}
            for obj in db.session.new:
                if isinstance(obj, TicketCarton):
                    existing_barcodes.add(obj.barcode)

            next_num = 1
            while True:
                candidate_barcode = f"{prefix}-{ticket_id}-{next_num:04d}"
                if candidate_barcode not in existing_barcodes:
                    if not TicketCarton.query.filter_by(barcode=candidate_barcode).first():
                        barcode_str = candidate_barcode
                        break
                next_num += 1

            new_carton = TicketCarton(
                ticket_id=ticket_id, barcode=barcode_str, created_by=user_id
            )
            db.session.add(new_carton)
            try:
                db.session.flush()
                break
            except IntegrityError:
                db.session.rollback()
                new_carton = None
                if attempt == 4:
                    raise

        for item in items:
            ticket_sku_id = item.get("ticket_sku_id")
            sku_id = item.get("sku_id")
            qty = item.get("qty", 0)

            # If ticket_sku_id was not provided, resolve from sku_id
            if not ticket_sku_id and sku_id:
                tsku = TicketSku.query.filter_by(
                    ticket_id=ticket_id, sku_id=sku_id
                ).first()
                if not tsku:
                    tsku = TicketSku(ticket_id=ticket_id, sku_id=sku_id, qty=0)
                    db.session.add(tsku)
                    db.session.flush()
                ticket_sku_id = tsku.id

            if not ticket_sku_id:
                return APIResponse.respond(
                    {"message": f"Invalid item — missing ticket_sku_id for sku_id {sku_id}"}, 400
                )

            carton_item = TicketCartonItem(
                carton_id=new_carton.id, ticket_sku_id=ticket_sku_id, qty=qty
            )
            db.session.add(carton_item)

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Carton created",
                "barcode": barcode_str,
                "carton_id": new_carton.id,
            },
            201,
        )

    except IntegrityError as ie:
        db.session.rollback()
        app.logger.warning(f"[create_carton] Integrity collision: {ie}")
        return APIResponse.respond(
            {"message": "Carton barcode conflict detected. Please retry generating the carton."},
            409,
        )
    except Exception as e:
        app.logger.exception(e)
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# ENDPOINT: POST /scan/<ticket_id>
# ---------------------------------------------------------------------------

@carton_packaging_resources.route("/scan/<int:ticket_id>", methods=["POST"])
@check_jwt
@role_required([1, 7, 12])
def scan_carton(user_id, user_role, ticket_id):
    """Mark a carton barcode as scanned."""
    try:
        data = request.get_json()
        barcode_input = (data.get("barcode") or "").strip()
        if not barcode_input:
            return APIResponse.respond({"message": "Barcode is required"}, 400)

        # 1. Exact or case-insensitive match
        carton = TicketCarton.query.filter(
            TicketCarton.ticket_id == ticket_id,
            db.func.upper(TicketCarton.barcode) == barcode_input.upper()
        ).first()

        # 2. Suffix / Substring match (e.g. if prefix differs like BOX vs BLK, or only suffix was scanned)
        if not carton:
            parts = barcode_input.upper().split("-")
            if len(parts) >= 2:
                # e.g., "2714-0001" or numeric carton sequence
                suffix = "-".join(parts[-2:])
                carton = TicketCarton.query.filter(
                    TicketCarton.ticket_id == ticket_id,
                    TicketCarton.barcode.ilike(f"%{suffix}")
                ).first()
            elif len(parts) == 1 and parts[0]:
                carton = TicketCarton.query.filter(
                    TicketCarton.ticket_id == ticket_id,
                    TicketCarton.barcode.ilike(f"%{parts[0]}")
                ).first()

        # 3. Numeric ID fallback
        if not carton and barcode_input.isdigit():
            carton = TicketCarton.query.filter(
                TicketCarton.ticket_id == ticket_id,
                TicketCarton.id == int(barcode_input)
            ).first()

        if not carton:
            return APIResponse.respond(
                {"message": "Invalid barcode or carton does not belong to this ticket"}, 404
            )

        if carton.is_scanned:
            return APIResponse.respond(
                {
                    "message": f"Carton {carton.barcode} is already scanned",
                    "barcode": carton.barcode,
                    "carton_id": carton.id,
                    "is_duplicate": True,
                },
                400,
            )

        carton.is_scanned = True
        carton.scanned_at = get_ist_now()
        carton.scanned_by = user_id

        db.session.commit()
        return APIResponse.respond(
            {
                "message": f"Carton {carton.barcode} scanned successfully",
                "barcode": carton.barcode,
                "carton_id": carton.id,
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


# ---------------------------------------------------------------------------
# ENDPOINT: DELETE /cartons/<carton_id>
# ---------------------------------------------------------------------------

@carton_packaging_resources.route("/cartons/delete/<int:carton_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
def delete_carton(user_id, user_role, carton_id):
    """Delete a carton and all its items."""
    try:
        carton = TicketCarton.query.get(carton_id)
        if not carton:
            return APIResponse.respond({"message": "Carton not found"}, 404)

        TicketCartonItem.query.filter_by(carton_id=carton_id).delete(synchronize_session=False)
        db.session.delete(carton)
        db.session.commit()
        return APIResponse.respond({"message": "Carton deleted"}, 200)

    except Exception as e:
        app.logger.exception(e)
        return HDCoError.server_error(rollback_db=True, error=e)
