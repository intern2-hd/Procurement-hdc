import os
from threading import Thread

from core.libs.barcode import (delete_file_later, draw_amazon_label,
                               draw_general_label, draw_inventory_label, mm_to_points)
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from flask import Blueprint, request, send_file
from reportlab.pdfgen import canvas

product_barcode_resources = Blueprint("product_barcode_resources", __name__)


@product_barcode_resources.route("/print", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 4])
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
        width_mm, height_mm = 60, 30
        width = mm_to_points(width_mm)
        height = mm_to_points(height_mm)

        c = canvas.Canvas(filename, pagesize=(width, height))

        for i in range(0, len(sku)):
            if barcodetype[i] == "general":
                draw_general_label(
                    c,
                    width,
                    height,
                    price[i],
                    sku[i],
                    barcode[i],
                    category[i],
                    quantity[i],
                )
            elif barcodetype[i] == "amazon":
                draw_amazon_label(
                    c, width, height, productName[i], sku[i], barcode[i], quantity[i]
                )
            elif barcodetype[i] == "inventory":
                draw_inventory_label(
                    c, width, height, sku[i], barcode[i], quantity[i]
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

