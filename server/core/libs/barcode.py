from datetime import datetime
import time, os
from reportlab.graphics.barcode import code128
from reportlab.lib.units import mm


def mm_to_points(mm_value):
    return mm_value * mm


def draw_general_label(c, width, height, mrp, sku, barcode_data, category, copies=1):
    margin = 2

    now = datetime.now()
    month = now.strftime("%B").upper()
    year = now.year

    if len(month) > 3:
        month = month[:3]

    for _ in range(copies):

        c.setFont("Helvetica-Bold", 11)
        c.drawString(margin, height - margin - 10, f"MRP-{mrp}")
        c.drawRightString(width - margin, height - margin - 10, f"{sku}")

        barcode = code128.Code128(
            barcode_data, barHeight=height * 0.135, barWidth=width * 0.00785
        )
        x = (width - barcode.width) / 2
        y = height - margin - 23
        barcode.drawOn(c, x, y)

        text_y = y - 6
        c.setFont("Helvetica-Bold", 7)
        c.drawCentredString(width / 2, text_y, barcode_data)

        y_moto = text_y - 8
        c.drawString(margin, y_moto, "HANDCRAFTED PREMIUM HAIR ACCESSORIES")

        y_man = y_moto - 8
        c.drawString(margin, y_man, "Mfd and Mktd by: Hairdrama Co India Pvt. Ltd")

        y_care = y_man - 8
        c.drawString(margin, y_care, "Customer care Executive:  + 91 7228956411")

        y_date = y_care - 8
        c.drawString(margin, y_date, f"PMY: {month} {year} COUNTRY OF ORIGIN: INDIA")

        c.setFont("Helvetica-Bold", 8)
        y_category = y_date - 12
        c.drawString(margin, y_category, f"Category:- {category}")

        c.showPage()


def draw_amazon_label(c, width, height, product, sku, barcode_data, copies=1):
    margin = 4

    for _ in range(copies):
        c.setFont("Helvetica-Bold", 6.25)
        y_desc = height - margin - 7
        words = product.split(" ")
        start = 0
        for i in range(0, len(words)):
            if len(" ".join(words[start:i])) > 45:
                c.drawString(margin, y_desc, f"{' '.join(words[start:i])}")
                y_desc -= 7
                start = i
            if i == len(words) - 1:
                c.drawString(margin, y_desc, f"{' '.join(words[start:i + 1])}")
                y_desc -= 7

        c.setFont("Helvetica-Bold", 7)
        y_sku = y_desc - 6
        c.drawString(margin, y_sku, f"{sku}")

        barcode = code128.Code128(
            barcode_data, barHeight=height * 0.15, barWidth=width * 0.0053
        )
        x = (width - barcode.width) / 2
        y = height - margin - 62
        barcode.drawOn(c, x, y)

        text_y = y - 9
        c.setFont("Helvetica-Bold", 8)
        c.drawCentredString(width / 2, text_y, barcode_data)

        c.showPage()


def draw_inventory_label(c, width, height, sku, barcode_data, copies):
    margin = 6

    for _ in range(copies):
        c.setFont("Helvetica-Bold", 14)

        y_sku = height - margin - 14
        c.drawCentredString(width / 2, y_sku, sku)

        barcode = code128.Code128(
            barcode_data, barHeight=height * 0.16, barWidth=width * 0.0065
        )
        x = (width - barcode.width) / 2
        y = y_sku - 30
        barcode.drawOn(c, x, y)

        text_y = y - 20
        c.setFont("Helvetica-Bold", 9)
        c.drawCentredString(width / 2, text_y, barcode_data)

        c.showPage()


def clean_barcode(value):
    try:
        # Handle numeric barcodes like 1234567890.0 → "1234567890"
        num = float(value)
        if num.is_integer():
            return str(int(num))
        return str(num)
    except (ValueError, TypeError):
        # If not numeric, return as string
        return str(value).strip()


def delete_file_later(file_path):
    # Wait for the response to be fully sent, then delete the file
    time.sleep(5)
    if os.path.exists(file_path):
        os.remove(file_path)
    else:
        print(f"File {file_path} not found for deletion.")
