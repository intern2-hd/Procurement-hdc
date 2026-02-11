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
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from flask import Blueprint, request, send_file
from reportlab.pdfgen import canvas

product_barcode_resources = Blueprint("product_barcode_resources", __name__)


@product_barcode_resources.route("/print", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 4, 7,3,2])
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

        filename = "labels.pdf"
        width_mm, height_mm = 80, 30  # Label size in mm
        margin_mm = 5  # Margin in mm
        margin_x = mm_to_points(margin_mm)
        margin_y = mm_to_points(margin_mm)

        # Total label size in points
        width = mm_to_points(width_mm)
        height = mm_to_points(height_mm)

        c = canvas.Canvas(filename, pagesize=(width, height))

        for i in range(len(sku)):
            if barcodetype[i] == "general":
                draw_general_label(
                    c,
                    width,
                    height,
                    mrp=price[i],
                    sku=sku[i],
                    barcode_data=barcode[i],
                    category=category[i],
                    copies=quantity[i],
                    x_offset=margin_x,
                    y_offset=margin_y,
                )
            elif barcodetype[i] == "demo":
                draw_Demo_label(
                    c,
                    width,
                    height,
                    
                    
                    copies=quantity[i],
                   
                    
                )    
            elif barcodetype[i] == "amazon":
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
            elif barcodetype[i] == "inventory":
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
            elif barcodetype[i] == "FBA_UAE":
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

        file_path = os.path.join(os.getcwd(), filename)
        response = send_file(file_path, as_attachment=False, mimetype="application/pdf")

        # Start a new thread to delete the file after sending the response
        thread = Thread(target=delete_file_later, args=(file_path,))
        thread.start()

        return response
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
