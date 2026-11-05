import os
import io

from threading import Thread

from flask import (
    Blueprint,
    request,
    send_file,
)

from reportlab.pdfgen import canvas

from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required

from core.libs.barcode import (
    delete_file_later,
    draw_amazon_label,
    draw_general_label,
    draw_Demo_label,
    draw_inventory_label,
    draw_FBA_UAE_label,
    draw_swiggy_final_label,
    mm_to_points,
    draw_blinkit_final_label,
    draw_myntaSjit_label,
    draw_ean_code_label,
    draw_simple_label,
    draw_sample_label,
)

product_barcode_resources = Blueprint(
    "product_barcode_resources",
    __name__
)


@product_barcode_resources.route(
    "/print",
    methods=["POST"],
    strict_slashes=False
)
@check_jwt
@role_required([1, 4, 7, 3, 2])
def print_barcode(user, role):

    """
    Print Barcode Labels
    """

    try:

        data = request.get_json()

        # =========================================================
        # COMMON DATA
        # =========================================================

        sku = data.get("sku", [])

        price = data.get("price", [])

        productName = data.get(
            "productName",
            []
        )

        barcode = data.get(
            "barcode",
            []
        )

        category = data.get(
            "category",
            []
        )

        barcodetype = data.get(
            "barcodetype",
            []
        )

        quantity = data.get(
            "quantity",
            []
        )

        mfd = data.get(
            "mfd",
            []
        )

        multi_sku_items = data.get(
            "multi_sku_items",
            []
        )

        project_name = data.get(
            "project_name",
            []
        )

        # =========================================================
        # SWIGGY FINAL LABEL DATA
        # =========================================================

        swiggy_item_code = data.get(
            "swiggy_item_code",
            []
        )

        po_number = data.get(
            "po_number",
            []
        )

        invoice_number = data.get(
            "invoice_number",
            []
        )

        month_year = data.get(
            "month_year",
            []
        )

        # =========================================================
        # RAW MATERIAL
        # =========================================================

        rm_types = data.get(
            "rm_types",
            []
        )

        rm_sizes = data.get(
            "rm_sizes",
            []
        )

        rm_bins = data.get(
            "rm_bins",
            []
        )
        myntra_style_ids = data.get(
            "myntra_style_ids",
            data.get("myntra_style_id", [])
        )

        sizes = data.get(
            "sizes",
            data.get("size", [])
        )
        make = data.get(
            "make",
            []
        )
        # =========================================================
        # CREATE PDF
        # =========================================================

        output = io.BytesIO()

        # =========================================================
        # DEFAULT PAGE SIZE
        # =========================================================

        default_width_mm = 80
        default_height_mm = 30

        default_width = mm_to_points(
            default_width_mm
        )

        default_height = mm_to_points(
            default_height_mm
        )

        c = canvas.Canvas(
            output,
            pagesize=(
                default_width,
                default_height
            )
        )

        # =========================================================
        # MARGINS
        # =========================================================

        margin_mm = 3

        margin_x = mm_to_points(
            margin_mm
        )

        margin_y = mm_to_points(
            margin_mm
        )

        # =========================================================
        # LOOP
        # =========================================================

        for i in range(len(sku)):

            btype = str(
                barcodetype[i]
            ).lower().strip()

            # =====================================================
            # DEFAULT LABEL SIZE
            # =====================================================

            width_mm = 80
            height_mm = 30

            # =====================================================
            # SWIGGY FINAL LABEL SIZE
            # =====================================================

            if btype == "swiggyflabel":

                # based on your image
                # more vertical height

                width_mm = 100
                height_mm = 150

            if btype in ["blinkit_final_label", "blinkit_master_carton", "master_carton", "amazon_master_carton", "multi_sku_master_carton"]:

                width_mm = 100
                height_mm = 150
                
            if btype in ["general", "myntra-sjit-label", "myntra_sjit_label"]:
                
                # Default was 30. Increased to 40 for General and Myntra-Sjit to give vertical room for text and Expiry.
                width_mm = 80
                height_mm = 40

            if btype in ["sample", "sample_barcode", "sample_label"]:
                width_mm = 80
                height_mm = 50


            # =====================================================
            # CONVERT TO POINTS
            # =====================================================

            width = mm_to_points(
                width_mm
            )

            height = mm_to_points(
                height_mm
            )

            # =====================================================
            # SET PAGE SIZE
            # =====================================================

            c.setPageSize((
                width,
                height
            ))

            # =====================================================
            # RAW MATERIAL
            # =====================================================

            if btype == "raw_material":

                from core.libs.barcode import (
                    draw_raw_material_label
                )

                draw_raw_material_label(
                    c,
                    width,
                    height,

                    sku=sku[i],

                    productName=productName[i],

                    barcode_data=barcode[i],

                    rm_bin=(
                        rm_bins[i]
                        if i < len(rm_bins)
                        else "N/A"
                    ),

                    copies=quantity[i],

                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            # =====================================================
            # GENERAL
            # =====================================================

            elif btype == "general":

                draw_general_label(
                    c,
                    width,
                    height,

                    mrp=price[i],

                    sku=sku[i],

                    barcode_data=barcode[i],

                    category=category[i],
                    
                    # mfd=(mfd[i] if mfd and i < len(mfd) else None),

                    copies=quantity[i],

                    x_offset=margin_x,
                    y_offset=margin_y,
                    # myntra_style_id=myntra_style_id
                )

            elif btype == "ean_code_label":

                draw_ean_code_label(
                    c,
                    width,
                    height,

                    mrp=price[i] if i < len(price) else 0,

                    sku=sku[i],

                    barcode_data=barcode[i],

                    category=category[i] if i < len(category) else "General",

                    copies=quantity[i],

                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            elif btype in ["sample", "sample_barcode", "sample_label"]:

                draw_sample_label(
                    c,
                    width,
                    height,
                    sku=sku[i],
                    product_name=productName[i] if i < len(productName) else "",
                    category=category[i] if i < len(category) else "General",
                    copies=quantity[i],
                    make=make[i] if make and i < len(make) else "HandCrafted",
                )

            # =====================================================
            # DEMO
            # =====================================================

            elif btype == "demo":

                draw_Demo_label(
                    c,
                    width,
                    height,

                    copies=quantity[i],

                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            # =====================================================
            # AMAZON
            # =====================================================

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

            # =====================================================
            # INVENTORY
            # =====================================================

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

            # =====================================================
            # SWIGGY FINAL LABEL
            # =====================================================

            elif btype == "swiggyflabel":

                draw_swiggy_final_label(
                    c,
                    width,
                    height,

                    sku=sku[i],

                    swiggy_item_code=(
                        swiggy_item_code[i]
                        if i < len(
                            swiggy_item_code
                        )
                        else ""
                    ),

                    invoice_number=(
                        invoice_number[i]
                        if i < len(
                            invoice_number
                        )
                        else ""
                    ),

                    qty=quantity[i],

                    barcode_data=barcode[i],

                    po_number=(
                        po_number[i]
                        if i < len(
                            po_number
                        )
                        else ""
                    ),

                    month_year=(
                        month_year[i]
                        if i < len(
                            month_year
                        )
                        else ""
                    ),

                    carton_barcode=(
                        category[i]
                        if i < len(category)
                        else ""
                    ),

                    copies=1,

                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            
            elif btype == "blinkit_final_label":
                draw_blinkit_final_label(
                    c,
                    width,
                    height,

                    sku = sku[i],
                    item_code = (
                        swiggy_item_code[i]
                        if i < len(swiggy_item_code)
                        else ""
                    ),
                    mrp=(
                        price[i]
                        if i < len(price)
                        else ""
                    ),

                    qty=(
                        quantity[i]
                        if i < len(quantity)
                        else 1
                    ),

                    barcode_data = barcode[i],

                    copies = 1,

                    x_offset = margin_x,
                    y_offset = margin_y,

                )

            elif btype == "blinkit_master_carton":
                from core.libs.barcode import draw_blinkit_master_carton
                draw_blinkit_master_carton(
                    c,
                    width,
                    height,
                    product_name=productName[i] if i < len(productName) else "",
                    mrp=price[i] if i < len(price) else "",
                    sku=sku[i] if i < len(sku) else "",
                    item_code=swiggy_item_code[i] if i < len(swiggy_item_code) else "",
                    barcode_data=barcode[i] if i < len(barcode) else "",
                    qty=quantity[i] if i < len(quantity) else 1,
                    carton_barcode=category[i] if i < len(category) else "",
                    copies=1,
                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            elif btype == "master_carton":
                from core.libs.barcode import draw_master_carton
                draw_master_carton(
                    c,
                    width,
                    height,
                    product_name=productName[i] if i < len(productName) else "",
                    mrp=price[i] if i < len(price) else "",
                    sku=sku[i] if i < len(sku) else "",
                    barcode_data=barcode[i] if i < len(barcode) else "",
                    qty=quantity[i] if i < len(quantity) else 1,
                    carton_barcode=category[i] if i < len(category) else "",
                    copies=1,
                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            elif btype == "amazon_master_carton":
                from core.libs.barcode import draw_amazon_master_carton
                draw_amazon_master_carton(
                    c,
                    width,
                    height,
                    product_name=productName[i] if i < len(productName) else "",
                    mrp=price[i] if i < len(price) else "",
                    sku=sku[i] if i < len(sku) else "",
                    item_code=swiggy_item_code[i] if i < len(swiggy_item_code) else "",
                    barcode_data=barcode[i] if i < len(barcode) else "",
                    qty=quantity[i] if i < len(quantity) else 1,
                    carton_barcode=category[i] if i < len(category) else "",
                    copies=1,
                    x_offset=margin_x,
                    y_offset=margin_y,
                )

            elif btype == "multi_sku_master_carton":
                from core.libs.barcode import draw_multi_sku_master_carton
                import json
                items_str = multi_sku_items[i] if i < len(multi_sku_items) else "[]"
                try:
                    items_list = json.loads(items_str) if items_str else []
                except:
                    items_list = []
                draw_multi_sku_master_carton(
                    c,
                    width,
                    height,
                    items_list=items_list,
                    carton_barcode=category[i] if i < len(category) else "",
                    project_name=project_name[i] if i < len(project_name) else "",
                    copies=1,
                    x_offset=margin_x,
                    y_offset=margin_y,
                )
                  

            elif btype in ["myntra-sjit-label", "myntra_sjit_label"]:

                draw_myntaSjit_label(
                    c,
                    width,
                    height,

                    mrp=price[i],

                    sku=sku[i],

                    barcode_data=barcode[i],

                    category=category[i],

                    myntra_style_id=(
                        myntra_style_ids[i]
                        if i < len(myntra_style_ids)
                        else ""
                    ),

                    size=(
                        sizes[i]
                        if i < len(sizes)
                        else ""
                    ),

                    copies=quantity[i],

                    x_offset=margin_x,
                    y_offset=margin_y,

                    month_year=(
                        month_year[i]
                        if month_year and i < len(month_year)
                        else None
                    ),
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

            # =====================================================
            # SIMPLE BARCODE
            # =====================================================

            elif btype == "simple":

                draw_simple_label(
                    c,
                    width,
                    height,

                    mrp=price[i],

                    sku=sku[i],

                    barcode_data=barcode[i],

                    copies=quantity[i],

                    x_offset=margin_x,
                    y_offset=margin_y,
                )

        # =========================================================
        # SAVE PDF
        # =========================================================

        c.save()

        output.seek(0)

        return send_file(
            output,
            as_attachment=False,
            mimetype="application/pdf",
            download_name="labels.pdf",
        )

    except Exception as e:
        import traceback
        with open('debug_error.log', 'w') as f:
            traceback.print_exc(file=f)
        return HDCoError.server_error(
            rollback_db=False,
            error=e
        )