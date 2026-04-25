import os
from threading import Thread

from core.libs.barcode import (
    delete_file_later,
    draw_amazon_label,
    draw_general_label,
    draw_Demo_label,
    draw_inventory_label,
    draw_FBA_UAE_label,
    mm_to_points,
)
import io
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from flask import Blueprint, request, send_file
from reportlab.pdfgen import canvas

product_barcode_resources = Blueprint("product_barcode_resources", __name__)


@product_barcode_resources.route("/print", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 4, 7, 3, 2])
def print_barcode(user, role):
    """Print Barcode label of products"""

    try:
        data = request.get_json()
        sku = data["sku"]
        price = data["price"]
        productName = data["productName"]
        barcode = data["barcode"]
        category = data["category"]
        barcodetype = data["barcodetype"]
        quantity = data["quantity"]

        # --- Extract New Fields ---
        rm_types = data.get("rm_types", [])
        rm_sizes = data.get("rm_sizes", [])
        rm_bins = data.get("rm_bins", [])


        # mrp_values = data.get("mrp_list", [])  # List of MRPs e.g. [1500, 1200]
        # batch_nos = data.get("batch_nos", [])  # List of Batch Nos
        # mfg_dates = data.get("mfg_dates", [])

        filename = "labels.pdf"
        width_mm, height_mm = 80, 30  # Label size in mm
        margin_mm = 5  # Margin in mm
        margin_x = mm_to_points(margin_mm)
        margin_y = mm_to_points(margin_mm)

        # Total label size in points
        width = mm_to_points(width_mm)
        height = mm_to_points(height_mm)

        output = io.BytesIO()
        c = canvas.Canvas(output, pagesize=(width, height))

        for i in range(len(sku)):
            btype = str(barcodetype[i]).lower().strip()

            if btype == "raw_material":
                # Helper function in core/libs/barcode.py
                from core.libs.barcode import draw_raw_material_label
                draw_raw_material_label(
                    c,
                    width,
                    height,
                    sku=sku[i],
                    productName=productName[i],
                    barcode_data=barcode[i],
                    # Replaced bottom numbers with Bin Location
                    rm_bin=rm_bins[i] if i < len(rm_bins) else "N/A",
                    copies=quantity[i],
                    x_offset=margin_x,
                    y_offset=margin_y,
                )




            if btype == "general":
                draw_general_label(
                    c,
                    width,
                    height,
                    mrp=price[i],
                    sku=sku[i],
                    barcode_data=barcode[i],
                    category=category[i],
                    copies=quantity[i],
                    # batch_no=batch_nos[i] if i < len(batch_nos) else "HD6D001",
                    # mfg_date=mfg_dates[i] if i < len(mfg_dates) else "04/2026",
                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            elif btype == "demo":
                draw_Demo_label(
                    c,
                    width,
                    height,
                    copies=quantity[i],
                    x_offset=margin_x,
                    y_offset=margin_y,
                )
            elif btype == "amazon":
                draw_amazon_label(
                    c,
                    width,
                    height,
                    product=productName[i],
                    sku=sku[i],
                    barcode_data=barcode[i],
                    copies=quantity[i],
                    x_offset=margin_x,
                    y_offset=margin_y,
                )
            elif btype == "inventory":
                draw_inventory_label(
                    c,
                    width,
                    height,
                    sku=sku[i],
                    barcode_data=barcode[i],
                    copies=quantity[i],
                    x_offset=margin_x,
                    y_offset=margin_y,
                )
            elif btype == "fba_uae":
                draw_FBA_UAE_label(
                    c,
                    width,
                    height,
                    product_name=productName[i],
                    sku=sku[i],
                    barcode_data=barcode[i],
                    copies=quantity[i],
                    x_offset=margin_x,
                    y_offset=margin_y,
                )

        c.save()
        output.seek(0)

        return send_file(
            output,
            as_attachment=False,
            mimetype="application/pdf",
            download_name="labels.pdf",
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
