from datetime import datetime
import time, os
from reportlab.graphics.barcode import code128
from reportlab.lib.units import mm

from reportlab.pdfbase.pdfmetrics import stringWidth





def mm_to_points(mm_value):
    return mm_value * mm


def draw_general_label(c, width, height, mrp, sku, barcode_data, category, copies=1, x_offset=6, y_offset=4):
    """
    General label drawing with proper left/right margins.
    x_offset → left margin
    y_offset → bottom margin
    """

    now = datetime.now()
    month = now.strftime("%B").upper()
    year = now.year

    if len(month) > 3:
        month = month[:3]

    for _ in range(copies):

        # Top row
        c.setFont("Helvetica-Bold", 11)
        # MOVED UP: Changed -10 to -7 to use top space and shift everything up
        top_y = height - y_offset - 5.5
        c.drawString(x_offset, top_y, f"MRP-{mrp}")
        c.drawRightString(width - x_offset, top_y, f"{sku}")

        # Barcode centered between margins (Wide Quiet Zone)
        barcode = code128.Code128(
            # Optimized for quiet zones
            barcode_data, barHeight=height * 0.12, barWidth=width * 0.0065
        )
        x = (width - barcode.width) / 2
        # Adjusted Y coordinate relative to the new top_y position
        y = top_y - 17 
        barcode.drawOn(c, x, y)

        # Barcode number
        text_y = y - 6
        c.setFont("Helvetica-Bold", 7)
        c.drawCentredString(width / 2, text_y, barcode_data)

        # Product info (Spacing reduced slightly to keep it compact)
        y_moto = text_y - 9 
        c.drawString(x_offset, y_moto, "HANDCRAFTED PREMIUM HAIR ACCESSORIES")

        # Keeping subsequent lines with tight -7 spacing
        y_man = y_moto - 7
        c.drawString(x_offset, y_man, "Mfd and Mktd by: Hairdrama Co India Pvt. Ltd")

        y_care = y_man - 7
        c.drawString(x_offset, y_care, "Customer care Executive:  + 91 7228956411")

        y_date = y_care - 7
        c.drawString(x_offset, y_date, f"PMY: {month} {year} COUNTRY OF ORIGIN: INDIA")

        # Category bold
        c.setFont("Helvetica-Bold", 8)
        y_category = y_date - 10
        c.drawString(x_offset, y_category, f"Category:- {category}")

        c.showPage()


def draw_Demo_label(c, width, height, copies=1, x_offset=8, y_offset=6):

    for _ in range(copies):

        usable_width = width - (x_offset * 2)

        # ===== TOP ROW =====
        c.setFont("Helvetica-Bold", 11)
        top_y = height - y_offset - 7

        # MRP only (no box, no value)
        # 1. Draw "MRP:"
        c.setFont("Helvetica-Bold", 11)
        c.drawString(x_offset, top_y, "MRP: Rs.")

# 2. Draw the Rupee Symbol (Vector)
# Offset it just after the "MRP:" text
       
        # Move "(Incl. of all taxes)" slightly inward (not full right)
        c.setFont("Helvetica", 10)
        c.drawCentredString(width / 2, top_y, "(Incl. of all taxes)")


        # ===== EXTRA GAP AFTER HEADER (important change) =====
        y_line = top_y - 26   # Increased gap (was 18)

        # ---- Company Name ----
        company_text = "Mfd. & Mktd. By: HAIRDRAMACO INDIA PVT. LTD."
        font_size = 10

        text_width = stringWidth(company_text, "Helvetica-Bold", font_size)

        while text_width > usable_width and font_size > 7:
            font_size -= 0.5
            text_width = stringWidth(company_text, "Helvetica-Bold", font_size)

        c.setFont("Helvetica-Bold", font_size)
        c.drawString(x_offset, y_line, company_text)

        # ---- Address (more breathing space) ----
        y_line -= 10
        c.setFont("Helvetica", 7.0)
        c.drawString(x_offset, y_line,
                     "10th Floor, Kataria Arcade, Makarba, Ahmedabad, Gujarat, 380051")

        # ---- Website ----
        y_line -= 10
        c.setFont("Helvetica-Bold", 8.5)
        c.drawString(x_offset, y_line, "www.hairdramaco.com")

        # ---- Email ----
        y_line -= 12
        c.drawString(x_offset, y_line,
                     "Customer Care: Email: contact@hairdramaco.com")

        # ---- Phone ----
        y_line -= 9
        c.drawString(x_offset, y_line,
                     "Ph. No.: +91 72290 32443")

        c.showPage()





def draw_amazon_label(c, width, height, product, sku, barcode_data, copies=1, x_offset=6, y_offset=4):
    """
    Amazon label with consistent margins.
    """
    for _ in range(copies):
        c.setFont("Helvetica-Bold", 6.25)
        y_desc = height - y_offset - 7
        words = product.split(" ")
        start = 0
        for i in range(0, len(words)):
            if len(" ".join(words[start:i])) > 45:
                c.drawString(x_offset, y_desc, f"{' '.join(words[start:i])}")
                y_desc -= 7
                start = i
            if i == len(words) - 1:
                c.drawString(x_offset, y_desc, f"{' '.join(words[start:i + 1])}")
                y_desc -= 7

        # SKU
        c.setFont("Helvetica-Bold", 7)
        y_sku = y_desc - 6
        c.drawString(x_offset, y_sku, f"{sku}")

        # Barcode
        barcode = code128.Code128(
            barcode_data, barHeight=height * 0.15, barWidth=width * 0.0053
        )
        x = (width - barcode.width) / 2
        y = height - y_offset - 62
        barcode.drawOn(c, x, y)

        # Barcode number
        text_y = y - 9
        c.setFont("Helvetica-Bold", 8)
        c.drawCentredString(width / 2, text_y, barcode_data)

        c.showPage()



def draw_inventory_label(c, width, height, sku, barcode_data, copies=1, x_offset=6, y_offset=4):
    """
    Inventory label with consistent margins.
    """
    for _ in range(copies):
        c.setFont("Helvetica-Bold", 14)

        # SKU
        y_sku = height - y_offset - 14
        c.drawCentredString(width / 2, y_sku, sku)

        # Barcode
        barcode = code128.Code128(
            barcode_data, barHeight=height * 0.16, barWidth=width * 0.0065
        )
        x = (width - barcode.width) / 2
        y = y_sku - 30
        barcode.drawOn(c, x, y)

        # Barcode text
        text_y = y - 20
        c.setFont("Helvetica-Bold", 9)
        c.drawCentredString(width / 2, text_y, barcode_data)

        c.showPage()

def draw_FBA_UAE_label(c, width, height, product_name, sku, barcode_data, copies=1, x_offset=6, y_offset=4):
    from reportlab.graphics.barcode.code128 import Code128
    
    padding = mm_to_points(2)
    inner_w = width - padding*2
    
    tiny = 6
    small = 8
    font = "Helvetica"
    font_bold = "Helvetica-Bold"

    # helper
    def compress_name_1line(name: str) -> str:
        # first 25 alphabates + ... + last 25 alphabates
        # (amazon fnsku label style)
        if len(name) <= 55:
            return name
        first25 = name[:25]
        last25  = name[-25:]
        return f"{first25} ... {last25}"

    for _ in range(copies):

        # BARCODE (bigger, long like screenshot)
        barcode = Code128(barcode_data, barHeight=mm_to_points(6), barWidth=0.99)
        bc_x = (width - barcode.width)/2
        bc_y = height - y_offset - padding - mm_to_points(10)
        barcode.drawOn(c, bc_x, bc_y)

        # FNSKU text
        c.setFont(font_bold, small)
        c.drawCentredString(width/2, bc_y - 9, barcode_data)

        # PRODUCT NAME compressed 1 line
        one_line_name = compress_name_1line(product_name)
        name_y = bc_y - 20
        c.setFont("Helvetica", 7.2)
        c.drawCentredString(width/2, name_y, one_line_name)

        # default NEW line
        c.setFont("Helvetica", 8)
        c.drawCentredString(width/6.5, name_y - 8, "New")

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
