from datetime import datetime
import time, os
from reportlab.graphics.barcode import code128
from reportlab.lib.units import mm

from reportlab.pdfbase.pdfmetrics import stringWidth






def mm_to_points(mm_value):
    return mm_value * mm

# this demo label processing work Rs added ........... (apporved from 15-06-2026)
def draw_general_label(c, width, height, mrp, sku, barcode_data, category, copies=1, x_offset=6, y_offset=4):
    """
    General label drawing with proper left/right margins.
    x_offset → left margin
    y_offset → bottom margin
    """

    now = datetime.now()
    month = now.strftime("%b").upper()
    year = now.year

    # Increase default margin so the printer doesn't cut off text on the left/right
    if x_offset < 14:
        x_offset = 14

    for _ in range(copies):
        # 1. TOP ROW - Shifted up to utilize upper space and prevent bottom cutting
        top_y = height - y_offset - 8 
        
        mrp_text = f"MRP: Rs. {mrp}/-"
        c.setFont("Helvetica-Bold", 10)
        c.drawString(x_offset, top_y, mrp_text)
        
        # Draw "(Incl. of all taxes)" dynamically after the MRP text to prevent overlapping
        mrp_width = stringWidth(mrp_text, "Helvetica-Bold", 10)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawString(x_offset + mrp_width + 5, top_y, "(Incl. of all taxes)")
        
        c.setFont("Helvetica-Bold", 9)
        c.drawRightString(width - x_offset, top_y, f"{sku}")

        # 2. BARCODE - Decreased barWidth (0.006) to reduce barcode length for better margins
        barcode = code128.Code128(barcode_data, barHeight=height * 0.12, barWidth=width * 0.006)
        bc_x = (width - barcode.width) / 2
        bc_y = top_y - 18  # Spaced slightly down
        barcode.drawOn(c, bc_x, bc_y)

        # Barcode number text
        c.setFont("Helvetica-Bold", 7)
        bc_text_y = bc_y - 7
        c.drawCentredString(width / 2, bc_text_y, barcode_data)

        # 3. CONTENT BLOCK - Increased line gaps and font sizes for clarity
        y_line = bc_text_y - 12
        
        c.setFont("Helvetica-Bold", 8.25)
        c.drawString(x_offset, y_line, "Mfd. & Mktd. By: HAIRDRAMACO INDIA PVT. LTD.")
        
        c.setFont("Helvetica-Bold", 7.25) 
        y_line -= 9.5
        c.drawString(x_offset, y_line, "10th Floor, Kataria Arcade, Makarba, Ahmedabad, GJ 380051")
        
        y_line -= 9.5
        contact_combined = f"Web: hairdramacompany.com | Ph: +91 7228956411"
        c.drawString(x_offset, y_line, contact_combined)
        
        y_line -= 9.5
        c.drawString(x_offset, y_line, "Mail: contact@hairdramacompany.com")

        # 4. FOOTER - Pushed further down
        y_line -= 10.5
        c.setFont("Helvetica-Bold", 8.0)
        c.drawString(x_offset, y_line, f"Category: {category}")
        
        y_line -= 8.5
        c.setFont("Helvetica-Bold", 7.5)
        c.drawRightString(width - x_offset, y_line, f"PMY: {month} {year} | ORIGIN: INDIA")

        c.showPage()








# Simplified label: MRP, SKU, Barcode, PMY/Origin only
def draw_simple_label(c, width, height, mrp, sku, barcode_data, copies=1, x_offset=6, y_offset=4):
    """
    Simplified label with only:
      - MRP + (Incl. of all taxes)
      - SKU code
      - Scannable barcode + UPC number
      - PMY (month/year) + ORIGIN
    """

    now = datetime.now()
    month = now.strftime("%b").upper()
    year = now.year

    # Ensure minimum margin so printer doesn't clip
    if x_offset < 14:
        x_offset = 14

    for _ in range(int(copies)):
        # 1. TOP ROW — MRP (left) + SKU (right)
        top_y = height - y_offset - 3

        mrp_text = f"MRP: Rs. {mrp}/-"
        c.setFont("Helvetica-Bold", 10)
        c.drawString(x_offset, top_y, mrp_text)

        # "(Incl. of all taxes)" placed right after MRP text
        mrp_width = stringWidth(mrp_text, "Helvetica-Bold", 10)
        c.setFont("Helvetica", 6.5)
        c.drawString(x_offset + mrp_width + 5, top_y, "(Incl. of all taxes)")

        # SKU on the right
        c.setFont("Helvetica-Bold", 9)
        c.drawRightString(width - x_offset, top_y, f"{sku}")

        # 2. BARCODE — centered, tall for easy scanning
        barcode = code128.Code128(barcode_data, barHeight=height * 0.35, barWidth=width * 0.006)
        bc_x = (width - barcode.width) / 2
        bc_y = top_y - 14 - (height * 0.35)
        barcode.drawOn(c, bc_x, bc_y)

        # UPC number below barcode
        c.setFont("Helvetica-Bold", 7)
        bc_text_y = bc_y - 8
        c.drawCentredString(width / 2, bc_text_y, barcode_data)

        # 3. FOOTER — PMY + ORIGIN (right below barcode number)
        y_line = bc_text_y - 9
        c.setFont("Helvetica-Bold", 6)
        c.drawRightString(width - x_offset, y_line, f"PMY: {month} {year} | ORIGIN: INDIA")

        c.showPage()


#  Previous  demo lebel and all ... in not live 

# def draw_general_label(c, width, height, mrp, sku, barcode_data, category, copies=1, x_offset=6, y_offset=4):
#     """
#     General label drawing with proper left/right margins.
#     x_offset → left margin
#     y_offset → bottom margin
#     """

#     now = datetime.now()
#     month = now.strftime("%B").upper()
#     year = now.year

#     if len(month) > 3:
#         month = month[:3]

#     for _ in range(copies):

#         # Top row
#         c.setFont("Helvetica-Bold", 11)
#         # MOVED UP: Changed -10 to -7 to use top space and shift everything up
#         top_y = height - y_offset - 5.5
#         c.drawString(x_offset, top_y, f"MRP-{mrp}")
#         c.drawRightString(width - x_offset - 9, top_y, f"{sku}")

#         # Barcode centered between margins (Wide Quiet Zone)
#         barcode = code128.Code128(
#             # Optimized for quiet zones
#             barcode_data, barHeight=height * 0.12, barWidth=width * 0.0065
#         )
#         x = (width - barcode.width) / 2
#         # Adjusted Y coordinate relative to the new top_y position
#         y = top_y - 17 
#         barcode.drawOn(c, x, y)

#         # Barcode number
#         text_y = y - 6
#         c.setFont("Helvetica-Bold", 7)
#         c.drawCentredString(width / 2, text_y, barcode_data)

#         # Product info (Spacing reduced slightly to keep it compact)
#         y_moto = text_y - 9 
#         c.drawString(x_offset, y_moto, "HANDCRAFTED PREMIUM HAIR ACCESSORIES")

#         # Keeping subsequent lines with tight -7 spacing
#         y_man = y_moto - 7
#         c.drawString(x_offset, y_man, "Mfd and Mktd by: Hairdrama Co India Pvt. Ltd")

#         y_care = y_man - 7
#         c.drawString(x_offset, y_care, "Customer care Executive:  + 91 7228956411")

#         y_date = y_care - 7
#         c.drawString(x_offset, y_date, f"PMY: {month} {year} COUNTRY OF ORIGIN: INDIA")

#         # Category bold
#         c.setFont("Helvetica-Bold", 8)
#         y_category = y_date - 10
#         c.drawString(x_offset, y_category, f"Category:- {category}")

#         c.showPage()



# Nilesh -MFD: chnage barcode ...

# def draw_general_label(c, width, height, mrp, sku, barcode_data, category, mfd=None, copies=1, x_offset=6, y_offset=4):
#     """
#     Minimal Label with adjusted barcode text spacing.
#     Increases the gap between the bars and the human-readable digits.
#     """
#     for _ in range(int(copies)):

#         mfd = "JULY 2026"
#         # 1. TOP ROW - Moved up to make room
#         top_y = height - y_offset - 2.5 
        
#         mrp_text = f"MRP: Rs. {mrp}/-"
#         c.setFont("Helvetica-Bold", 14)  # Increased font size for MRP
#         c.drawString(x_offset, top_y, mrp_text)
        
#         c.setFont("Helvetica-Bold", 13)  # Increased font size for SKU
#         c.drawRightString(width - x_offset, top_y, f"{sku}")

#         # Place taxes text below the MRP and SKU, centered
#         c.setFont("Helvetica-Bold", 7)
#         c.drawCentredString(width / 2, top_y - 12, "(Incl. of all taxes)")

#         # 2. BARCODE SECTION
#         # barHeight=30 ensures it stays within the label height
#         barcode = code128.Code128(barcode_data, barHeight=30, barWidth=1.1)
        
#         bc_x = (width - barcode.width) / 2
#         # Bars start 46 points below the top text line to preserve barcode position
#         bc_y = top_y - 46  
        
#         barcode.drawOn(c, bc_x, bc_y)

#         # 3. BARCODE TEXT (Human readable)
#         c.setFont("Helvetica-Bold", 12)
#         # CHANGED: Increased offset to -15 to move text more below the bars
#         c.drawCentredString(width / 2, bc_y - 15, str(barcode_data))

#         if mfd:
#             # 4. MFD TEXT
#             c.setFont("Helvetica-Bold", 11)
#             c.drawString(x_offset, bc_y - 26, f"MFD: {mfd}")

#         c.showPage()


# custom draw label set-0348

# def draw_general_label(c, width, height, mrp, sku, barcode_data, category, copies, batch_no, mfg_date, x_offset, y_offset):
#     for _ in range(int(copies)):
#         # Left margin for text
#         left_text_x = x_offset + 5
#         # Top starting position
#         top_y = height - y_offset
        
#         # --- 1. Draw Text (Left Side) ---
#         c.setFont("Helvetica-Bold", 12)
#         c.drawString(left_text_x, top_y - 15, f"{mrp}") # Price
        
#         c.setFont("Helvetica", 10)
#         c.drawString(left_text_x, top_y - 35, f"{batch_no}") # Batch
#         c.drawString(left_text_x, top_y - 55, f"{mfg_date}") # MFG Date

#         # --- 2. Draw Barcode (Right Side) ---
#         # barWidth=1.0 makes the barcode narrower to avoid overlapping
#         # barHeight=40 gives it good scan-ability
#         bc = code128.Code128(barcode_data, barHeight=40, barWidth=1.0)
        
#         # Position barcode on the right half of the label
#         # This ensures it never touches the text on the left
#         barcode_x = width - bc.width - x_offset - 5
#         barcode_y = y_offset + 12
#         bc.drawOn(c, barcode_x, barcode_y)

#         # --- 3. Draw EAN Number (Below Barcode) ---
#         c.setFont("Helvetica", 8)
#         # Center the EAN number specifically under the barcode
#         ean_center_x = barcode_x + (bc.width / 2)
#         c.drawCentredString(ean_center_x, y_offset + 2, str(barcode_data))

#         c.showPage()




# set-0348 ink - cartidge printer...///

# def draw_general_label(c, width, height, mrp, sku, barcode_data, category, copies=1, x_offset=6, y_offset=4):
#     """
#     Custom draw label for specific SKU box with one column MRP, Batch, Month/Year
#     """
#     batch_no = "HD6D002"
#     mfg_date = "JUNE - 2026"

#     for _ in range(int(copies)):
#         # Left margin for text
#         left_text_x = x_offset + 5
#         # Top starting position
#         top_y = height - y_offset
        
#         # --- 1. Draw Text (Left Side) ---
#         c.setFont("Helvetica-Bold", 16)
#         c.drawString(left_text_x, top_y - 16, f"{mrp}/-") # Price
        
#         c.setFont("Helvetica-Bold", 12)
#         c.drawString(left_text_x, top_y - 36, f"{batch_no}") # Batch
#         c.drawString(left_text_x, top_y - 56, f"{mfg_date}") # MFG Date

#         # --- 2. Draw Barcode (Right Side) ---
#         # Increased height slightly since text is removed
#         # bc = code128.Code128(barcode_data, barHeight=45, barWidth=1.0)
        
#         # barcode_x = width - bc.width - x_offset - 5
#         # barcode_y = y_offset + 8
#         # bc.drawOn(c, barcode_x, barcode_y)

#         c.showPage()

# def draw_Demo_label(c, width, height, copies=1, x_offset=8, y_offset=6):

#     for _ in range(copies):

#         usable_width = width - (x_offset * 2)

#         # ===== TOP ROW =====
#         c.setFont("Helvetica-Bold", 11)
#         top_y = height - y_offset - 7

#         # MRP only (no box, no value)
#         # 1. Draw "MRP:"
#         c.setFont("Helvetica-Bold", 11)
#         c.drawString(x_offset, top_y, "MRP: Rs.")

# # 2. Draw the Rupee Symbol (Vector)
# # Offset it just after the "MRP:" text
       
#         # Move "(Incl. of all taxes)" slightly inward (not full right)
#         c.setFont("Helvetica", 10)
#         c.drawCentredString(width / 2, top_y, "(Incl. of all taxes)")


#         # ===== EXTRA GAP AFTER HEADER (important change) =====
#         y_line = top_y - 26   # Increased gap (was 18)

#         # ---- Company Name ----
#         company_text = "Mfd. & Mktd. By: HAIRDRAMACO INDIA PVT. LTD."
#         font_size = 10

#         text_width = stringWidth(company_text, "Helvetica-Bold", font_size)

#         while text_width > usable_width and font_size > 7:
#             font_size -= 0.5
#             text_width = stringWidth(company_text, "Helvetica-Bold", font_size)

#         c.setFont("Helvetica-Bold", font_size)
#         c.drawString(x_offset, y_line, company_text)

#         # ---- Address (more breathing space) ----
#         y_line -= 10
#         c.setFont("Helvetica", 7.0)
#         c.drawString(x_offset, y_line,
#                      "10th Floor, Kataria Arcade, Makarba, Ahmedabad, Gujarat, 380051")

#         # ---- Website ----
#         y_line -= 10
#         c.setFont("Helvetica-Bold", 8.5)
#         c.drawString(x_offset, y_line, "www.hairdramaco.com")

#         # ---- Email ----
#         y_line -= 12
#         c.drawString(x_offset, y_line,
#                      "Customer Care: Email: contact@hairdramaco.com")

#         # ---- Phone ----
#         y_line -= 9
#         c.drawString(x_offset, y_line,
#                      "Ph. No.: +91 72290 32443")

#         c.showPage()


    

#     from datetime import datetime

#     now = datetime.now()
#     month = now.strftime("%B").upper()
#     year = now.year

#     if len(month) > 3:
#         month = month[:3]

#     for _ in range(copies):

#         # Top row
#         c.setFont("Helvetica-Bold", 11)

#         top_y = height - y_offset - 5.5

#         c.drawString(x_offset, top_y, f"MRP-{mrp}")
#         c.drawRightString(width - x_offset, top_y, f"{sku}")

#         # Product info
#         c.setFont("Helvetica-Bold", 7)

#         y_moto = top_y - 15
#         c.drawString(x_offset, y_moto, "HANDCRAFTED PREMIUM HAIR ACCESSORIES")

#         y_man = y_moto - 7
#         c.drawString(x_offset, y_man, "Mfd and Mktd by: Hairdrama Co India Pvt. Ltd")

#         y_care = y_man - 7
#         c.drawString(x_offset, y_care, "Customer care Executive: +91 7228956411")

#         # NEW LINE ADDED
#         y_size = y_care - 7
#         c.drawString(x_offset, y_size, "Size- Onesize, Qty- 1 PC")

#         y_date = y_size - 7
#         c.drawString(
#             x_offset,
#             y_date,
#             f"PMY: {month} {year} COUNTRY OF ORIGIN: INDIA"
#         )

#         # Category bold
#         c.setFont("Helvetica-Bold", 8)

#         y_category = y_date - 10
#         c.drawString(x_offset, y_category, f"Category:- {category}")

#         c.showPage()


# Only Barcode Label - Myntra
# def draw_general_label(
#     c,
#     width,
#     height,
#     mrp,
#     sku,
#     barcode_data,
#     category,
#     copies=1,
#     x_offset=4,
#     y_offset=4
# ):
#     """
#     Draws wider barcode while keeping it inside label.
#     """

#     for _ in range(copies):

#         # Increased barcode width
#         barcode = code128.Code128(
#             barcode_data,
#             barHeight=height * 0.18,
#             barWidth=1.1   # Increased width
#         )

#         # Available printable width
#         available_width = width - (x_offset * 2)

#         # Auto-fit if too large
#         if barcode.width > available_width:
#             scale_factor = available_width / barcode.width
#         else:
#             scale_factor = 1

#         # Final scaled width
#         barcode_width_scaled = barcode.width * scale_factor

#         # Center barcode
#         x = (width - barcode_width_scaled) / 2

#         # Vertical position
#         y = height - y_offset - 42

#         # Draw barcode
#         c.saveState()
#         c.translate(x, y)
#         c.scale(scale_factor, 1)
#         barcode.drawOn(c, 0, 0)
#         c.restoreState()

#         # Barcode number
#         text_y = y - 8

#         c.setFont("Helvetica-Bold", 8)
#         c.drawCentredString(width / 2, text_y, barcode_data)

#         # SKU name
#         sku_y = text_y - 10

#         c.setFont("Helvetica-Bold", 8)
#         c.drawCentredString(width / 2, sku_y, f"SKU: {sku}")

#         c.showPage()

# here myntra manali ma'am clp-0356  label

def draw_myntaSjit_label(
        c,
        width,
        height,
        mrp,
        sku,
        barcode_data,
        category,
        myntra_style_id="",
        size="",
        copies=1,
        x_offset=6,
        y_offset=4,
        month_year=None,
        is_set=None,
):
    from datetime import datetime
    from reportlab.graphics.barcode import code128

    now = datetime.now()
    if month_year and str(month_year).strip():
        parts = str(month_year).strip().split()
        month = parts[0].upper()[:3]
        try:
            pmy_year = int(parts[1])
        except (IndexError, ValueError):
            pmy_year = now.year
    else:
        month = now.strftime("%b").upper()
        pmy_year = now.year

    expiry_year = pmy_year + 2

    category_upper = str(category or "").strip().upper()
    sku_upper = str(sku or "").strip().upper()
    size_upper = str(size or "").strip().upper()

    if is_set is None:
        is_set = (
            "SET" in category_upper
            or sku_upper.startswith("SET")
            or size_upper in ["PACK", "SET"]
        )

    for _ in range(int(copies)):

        # =====================================================
        # PADDING / MARGINS
        # =====================================================
        content_x = x_offset + 4         # Left text alignment
        right_x = width - x_offset - 4   # Right text alignment

        # =====================================================
        # BARCODE
        # =====================================================
        # Compact bar height (~8.5mm = 24 points) ensuring a quiet zone at top
        bar_height = 24
        barcode = code128.Code128(
            barcode_data,
            barHeight=bar_height,
            barWidth=1.1
        )

        available_width = width - (x_offset * 2) - 8

        if barcode.width > available_width:
            scale_factor = available_width / barcode.width
        else:
            scale_factor = 1

        barcode_width_scaled = barcode.width * scale_factor
        bc_x = (width - barcode_width_scaled) / 2

        # Barcode position: top of bars is properly below top margin
        bc_y = height - y_offset - 2 - bar_height

        c.saveState()
        c.translate(bc_x, bc_y)
        c.scale(scale_factor, 1)
        barcode.drawOn(c, 0, 0)
        c.restoreState()

        # =====================================================
        # BARCODE NUMBER
        # =====================================================
        c.setFont("Helvetica-Bold", 8)
        bc_text_y = bc_y - 7
        c.drawCentredString(width / 2, bc_text_y, barcode_data)

        # =====================================================
        # MRP + TAX + SKU
        # =====================================================
        info_y = bc_text_y - 9.5

        # MRP (Left)
        c.setFont("Helvetica-Bold", 9.5)
        c.drawString(content_x, info_y, f"MRP: Rs. {mrp}/-")

        # TAX TEXT (Center)
        c.setFont("Helvetica", 6.5)
        c.drawCentredString(width / 2, info_y, "(Incl. of all taxes)")

        # SKU (Right)
        c.setFont("Helvetica-Bold", 8.5)
        c.drawRightString(right_x, info_y, f"{sku}")

        # =====================================================
        # MANUFACTURER & ADDRESS
        # =====================================================
        y_line = info_y - 9

        # Manufacturer (Bold)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawString(content_x, y_line, "Mfd. & Mktd. By: HAIRDRAMACO INDIA PVT. LTD.")

        # Address (Normal text - prevents ink bleed on small prints)
        y_line -= 7
        c.setFont("Helvetica-Bold", 7.5)
        c.drawString(content_x, y_line, "10th Floor, Kataria Arcade, Ahmedabad, GJ 380051")

        # Customer Care
        y_line -= 7  
        c.drawString(content_x, y_line, "Customer Care: +91 7228956411")

        # =====================================================
        # CATEGORY & SIZE/QTY
        # =====================================================
        y_line -= 8

        # Category (Left)
        c.setFont("Helvetica-Bold", 7)
        c.drawString(content_x, y_line, f"Category: {category}")

        # Size/Qty (Right)
        c.setFont("Helvetica-Bold", 7)
        size_clean = str(size).strip().lower()
        if size_clean == "pack":
            size_qty_text = "Size-PACK Qty-1 SET"
        else:
            size_qty_text = "Size-OneSize Qty-1 PC"
        c.drawRightString(right_x, y_line, size_qty_text)

        # =====================================================
        # STYLE ID & PMY / ORIGIN
        # =====================================================
        y_line -= 8.5 

        # STYLE ID (Left)
        c.setFont("Helvetica-Bold", 9)
        c.drawString(content_x, y_line, f"STYLE ID: {myntra_style_id}")

        # PMY / ORIGIN (Right)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawRightString(right_x, y_line, f"PMY: {month} {pmy_year} | ORIGIN: INDIA")

        # =====================================================
        # EXPIRY (Below PMY - Only for SET SKUs)
        # =====================================================
        if is_set:
            y_line -= 7.5
            c.setFont("Helvetica-Bold", 6.5)
            c.drawRightString(right_x, y_line, f"Expiry - {month} {expiry_year}")

        # =====================================================
        # PAGE END
        # =====================================================
        c.showPage()


# Only Barcode Label - Myntra

# def draw_general_label(
#     c,
#     width,
#     height,
#     mrp,
#     sku,
#     barcode_data,
#     category,
#     copies=1,
#     x_offset=4,
#     y_offset=4
# ):
#     """
#     Draws wider barcode while keeping it inside label.
#     """

#     for _ in range(copies):

#         # Increased barcode width
#         barcode = code128.Code128(
#             barcode_data,
#             barHeight=height * 0.18,
#             barWidth=1.1   # Increased width
#         )

#         # Available printable width
#         available_width = width - (x_offset * 2)

#         # Auto-fit if too large
#         if barcode.width > available_width:
#             scale_factor = available_width / barcode.width
#         else:
#             scale_factor = 1

#         # Final scaled width
#         barcode_width_scaled = barcode.width * scale_factor

#         # Center barcode
#         x = (width - barcode_width_scaled) / 2

#         # Vertical position
#         y = height - y_offset - 42

#         # Draw barcode
#         c.saveState()
#         c.translate(x, y)
#         c.scale(scale_factor, 1)
#         barcode.drawOn(c, 0, 0)
#         c.restoreState()

#         # Barcode number
#         text_y = y - 8

#         c.setFont("Helvetica-Bold", 8)
#         c.drawCentredString(width / 2, text_y, barcode_data)

#         # SKU name
#         sku_y = text_y - 10

#         c.setFont("Helvetica-Bold", 8)
#         c.drawCentredString(width / 2, sku_y, f"SKU: {sku}")

#         c.showPage()


def draw_Demo_label(c, width, height, copies=1, x_offset=6, y_offset=4):
    

    for _ in range(copies):
        usable_width = width - (x_offset * 2)
        
        # ===== TOP ROW (MRP) =====
        # Reduced y_offset to give more room at the bottom
        c.setFont("Helvetica-Bold", 10)
        top_y = height - y_offset - 10
        c.drawString(x_offset + 5, top_y, "MRP: Rs.")

        c.setFont("Helvetica-Bold", 9)
        # Using drawString instead of Centred to keep it on one line easily
        c.drawCentredString(width / 2 + 15, top_y, "(Incl. of all taxes)")

        # ===== COMPANY DETAILS =====
        # Start a bit higher up to gain vertical real estate
        y_line = top_y - 18 
        
        company_text = "Mfd. & Mktd. By: HAIRDRAMACO INDIA PVT. LTD."
        font_size = 7.5 # Slightly smaller to ensure it fits the width

        text_width = stringWidth(company_text, "Helvetica-Bold", font_size)
        while text_width > usable_width and font_size > 6:
            font_size -= 0.5
            text_width = stringWidth(company_text, "Helvetica-Bold", font_size)

        c.setFont("Helvetica-Bold", font_size)
        
        # Calculate left_edge to keep the block centered as a whole
        center_x = width / 2
        left_edge = center_x - (text_width / 2)

        # Company Name
        c.drawString(left_edge, y_line, company_text)

        # Tightened line spacing (from 7 down to 6.5 or 6)
        line_spacing = 6.5

        # Address Line 1
        y_line -= line_spacing
        c.setFont("Helvetica-Bold", 7)
        c.drawString(left_edge, y_line, "10th Floor, Kataria Arcade, Makarba, Ahmedabad,")

        # Address Line 2
        y_line -= line_spacing
        c.drawString(left_edge, y_line, "Gujarat, 380051")

        # Website
        y_line -= line_spacing
        c.drawString(left_edge, y_line, "www.hairdramacompany.com")

        # Customer Care Email
        y_line -= (line_spacing + 1) # Small extra gap for readability
        c.setFont("Helvetica-Bold", 6.5)
        c.drawString(left_edge, y_line, "Customer Care: Email: contact@hairdramacompany.com")

        # Phone Number - Now it has plenty of room
        y_line -= line_spacing
        c.setFont("Helvetica-Bold", 7)
        c.drawString(left_edge, y_line, "Ph. No.: +91 72290 32443")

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


def draw_raw_material_label(c, width, height, sku, productName, barcode_data, rm_bin, copies=1, x_offset=6, y_offset=4):
    """
    Optimized Layout:
    - SKU: Very Top
    - Name: Below SKU
    - Barcode: Centered (Pushed Up)
    - BIN: Absolute Bottom (Pushed Down)
    """
    for _ in range(copies):
        # 1. SKU at Top
        c.setFont("Helvetica-Bold", 12)
        top_y = height - 12 
        c.drawCentredString(width / 2, top_y, str(sku))

        # 2. Product Name
        c.setFont("Helvetica", 8)
        name_y = top_y - 10
        display_name = (productName[:45] + '..') if len(productName) > 45 else productName
        c.drawCentredString(width / 2, name_y, display_name)

        # 3. Barcode - Pushed UP away from BIN
        # Height set to 22 points to keep it compact
        bc = code128.Code128(barcode_data, barHeight=22, barWidth=1.1)
        bc_x = (width - bc.width) / 2
        
        # INCREASED THIS VALUE: shifted from 12 to 16 to move barcode up
        bc_y = 16 
        bc.drawOn(c, bc_x, bc_y)

        # 4. BIN at Bottom - Pushed DOWN
        c.setFont("Helvetica-Bold", 10)
        # DECREASED THIS VALUE: shifted from 4 to 3 to move text down to edge
        c.drawCentredString(width / 2, 3, f"BIN: {rm_bin}")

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


def draw_swiggy_final_label(
    c,
    width,
    height,
    sku,
    swiggy_item_code,
    invoice_number,
    qty,
    barcode_data,
    po_number,
    month_year,
    carton_barcode="",
    copies=1,
    x_offset=10,
    y_offset=10,
):

    from datetime import datetime
    from reportlab.graphics.barcode import code128

    for _ in range(int(copies)):

        left_x = x_offset
        colon_x = 118
        value_x = 140

        y = height - 26

        # =====================================================
        # SKU
        # =====================================================

        c.setFont("Helvetica-Bold", 18)

        c.drawString(left_x, y, "SKU")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(sku))

        # =====================================================
        # SKU CODE
        # =====================================================

        y -= 26

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "SKU Code")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(swiggy_item_code))

        # =====================================================
        # INVOICE
        # =====================================================

        y -= 24

        c.drawString(left_x, y, "Invoice No")
        c.drawString(colon_x, y, ":")

        invoice_text = (
            str(invoice_number)
            if invoice_number
            else "<Empty>"
        )

        c.drawString(value_x, y, invoice_text)

        # =====================================================
        # QTY
        # =====================================================

        y -= 24

        c.drawString(left_x, y, "QTY")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(qty))

        # =====================================================
        # EAN LABEL
        # =====================================================

        y -= 34

        c.drawString(left_x, y + 10, "EAN barcode")
        c.drawString(colon_x, y + 10, ":")

        # =====================================================
        # BARCODE
        # =====================================================

        barcode_value = clean_barcode(barcode_data)

        barcode = code128.Code128(
            barcode_value,
            barHeight=28,
            barWidth=0.82,
        )

        barcode_x = value_x
        barcode_y = y

        barcode.drawOn(
            c,
            barcode_x,
            barcode_y,
        )

        # Barcode number

        c.setFont("Helvetica", 10)

        c.drawCentredString(
            barcode_x + (barcode.width / 2),
            barcode_y - 10,
            barcode_value,
        )

        # =====================================================
        # PO NUMBER
        # =====================================================

        y = barcode_y - 38

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "PO number")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(po_number))

        # =====================================================
        # MONTH YEAR
        # =====================================================

        y -= 36

        c.setFont("Helvetica-Bold", 11)

        month_text = (
            month_year
            if month_year
            else datetime.now().strftime("%b %Y").upper()
        )

        c.drawString(
            left_x,
            y,
            f"MONTH & YEAR OF MANUFACTURE: {month_text}",
        )

        # =====================================================
        # MARKETED BY
        # =====================================================

        y -= 32
        c.setFont("Helvetica-Bold", 12)
        c.drawString(    left_x,    y,    "MARKETED BY:",)
        marketed_by = "HAIRDRAMACO INDIA PVT. LTD."
        marketed_x = 110
        font_size = 11
        c.setFont(    "Helvetica-Bold",    font_size,)
        c.drawString(    marketed_x,    y,    marketed_by,)
        

        # =====================================================
        # ADDRESS 1
        # =====================================================

        y -= 18

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            left_x,
            y,
            "1001-1002, 10th floor, Kataria Arcade,",
        )

        y -= 14

        c.drawString(
            left_x,
            y,
            "Makarba, Ahmedabad, Gujarat India-380051",
        )

        y -= 32
        y -= 32

        c.setFont("Helvetica-Bold", 10)

        c.drawString(
         left_x,
         y,
         "CONSUMER CARE:",
)
        

        # =====================================================
        # PHONE
        # =====================================================

        y -= 18

        c.drawString(
            left_x,
            y,
            "PH: 7228956411",
        )

        # =====================================================
        # EMAIL
        # =====================================================

        y -= 20

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            left_x,
            y,
            "E-mail: contact@hairdramacompany.com",
        )

        # =====================================================
        # COUNTRY
        # =====================================================

        y -= 18

        c.drawString(
            left_x,
            y,
            "Country of origin: INDIA",
        )

        # =====================================================
        # CARTON BARCODE
        # =====================================================

        y -= 50
        carton_val = clean_barcode(carton_barcode)

        from reportlab.graphics.barcode import qr
        from reportlab.graphics.shapes import Drawing
        from reportlab.graphics import renderPDF
        
        qr_size = 45
        qr_code = qr.QrCodeWidget(carton_val)
        qr_code.barWidth = qr_size
        qr_code.barHeight = qr_size
        d = Drawing(qr_size, qr_size)
        d.add(qr_code)
        renderPDF.draw(d, c, width / 2 - (qr_size / 2), y)
        
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(width / 2, y - 12, carton_val)

        # =====================================================
        # CARTON BARCODE
        # =====================================================

        y -= 50
        carton_val = clean_barcode(carton_barcode)

        from reportlab.graphics.barcode import qr
        from reportlab.graphics.shapes import Drawing
        from reportlab.graphics import renderPDF
        
        qr_size = 45
        qr_code = qr.QrCodeWidget(carton_val)
        qr_code.barWidth = qr_size
        qr_code.barHeight = qr_size
        d = Drawing(qr_size, qr_size)
        d.add(qr_code)
        renderPDF.draw(d, c, width / 2 - (qr_size / 2), y)
        
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(width / 2, y - 12, carton_val)

        # =====================================================
        # END PAGE
        # =====================================================

        c.showPage()



#  This part i had done for Blinkit Abhishake bhai Big lebels.../

def draw_blinkit_final_label(
    c,
    width,
    height,
    sku,
    item_code,
    mrp,
    qty,
    barcode_data,
    copies=1,
    x_offset=10,
    y_offset=10,
):

    for _ in range(int(copies)):

        left_x = x_offset
        colon_x = 118
        value_x = 140

        y = height - 26

        # SKU
        c.setFont("Helvetica-Bold", 18)

        c.drawString(left_x, y, "SKU")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(sku))

        # ITEM ID
        y -= 26

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "ITEM ID")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(item_code))

        # MRP
        y -= 24

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "MRP")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, f"Rs. {mrp}/-")

        # Inclusive tax text
        y -= 12

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            value_x,
            y,
            "(Inclusive of all taxes)"
        )

        # QTY
        y -= 24

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "QTY")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, "")

        # EAN LABEL
        y -= 36

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y + 10, "EAN barcode")
        c.drawString(colon_x, y + 10, ":")

        # BARCODE
        barcode_value = clean_barcode(barcode_data)

        barcode = code128.Code128(
            barcode_value,
            barHeight=28,
            barWidth=0.82,
        )

        barcode_x = value_x
        barcode_y = y

        barcode.drawOn(
            c,
            barcode_x,
            barcode_y,
        )

        c.setFont("Helvetica", 10)

        c.drawCentredString(
            barcode_x + (barcode.width / 2),
            barcode_y - 10,
            barcode_value,
        )

        # MONTH YEAR
        y -= 36

        c.setFont("Helvetica-Bold", 11)

        month_text = datetime.now().strftime("%b %Y").upper()

        c.drawString(
            left_x,
            y,
            f"MONTH & YEAR OF MANUFACTURE: {month_text}",
        )

        # MARKETED BY
        y -= 32

        c.setFont("Helvetica-Bold", 12)

        c.drawString(left_x, y, "MARKETED BY:")

        marketed_by = "HAIRDRAMACO INDIA PVT. LTD."

        marketed_x = 110

        c.setFont("Helvetica-Bold", 11)

        c.drawString(marketed_x, y, marketed_by)

        # ADDRESS
        y -= 18

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            left_x,
            y,
            "1001-1002, 10th floor, Kataria Arcade,"
        )

        y -= 14

        c.drawString(
            left_x,
            y,
            "Makarba, Ahmedabad, Gujarat India-380051"
        )

        # CONSUMER CARE
        y -= 22

        c.setFont("Helvetica-Bold", 10)

        c.drawString(left_x, y, "CONSUMER CARE:")

        # PHONE
        y -= 18

        c.drawString(
            left_x,
            y,
            "PH: 7228956411"
        )

        # EMAIL
        y -= 20

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            left_x,
            y,
            "E-mail: contact@hairdramacompany.com"
        )

        # COUNTRY
        y -= 18

        c.drawString(
            left_x,
            y,
            "Country of origin: INDIA"
        )

        c.showPage()




# Tulsi Bhai Nordstrom labels ...///

def draw_ean_code_label(
    c,
    width,
    height,
    mrp,
    sku,
    barcode_data,
    category,
    copies=1,
    x_offset=4,
    y_offset=4
):
    """
    Barcode Label Layout

    [BARCODE]

    8904409520225

    BNS-0596
    """

    for _ in range(int(copies)):

        # Create barcode
        barcode = code128.Code128(
            str(barcode_data),
            barHeight=35,      # Barcode height
            barWidth=1.2       # Barcode width
        )

        # Center barcode horizontally
        bc_x = (width - barcode.width) / 2

        # Position barcode near top
        bc_y = height - barcode.height - 15

        barcode.drawOn(c, bc_x, bc_y)

        # Barcode Number
        c.setFont("Helvetica-Bold", 11)
        c.drawCentredString(
            width / 2,
            bc_y - 14,
            str(barcode_data)
        )

        # SKU
        c.setFont("Helvetica-Bold", 10)
        c.drawCentredString(
            width / 2,
            bc_y - 28,
            str(sku)
        )

        c.showPage()


def draw_blinkit_master_carton(
    c,
    width,
    height,
    product_name,
    mrp,
    sku,
    item_code,
    barcode_data,
    qty,
    carton_barcode,
    copies=1,
    x_offset=10,
    y_offset=10,
):
    from datetime import datetime
    from reportlab.graphics.barcode import code128

    for _ in range(int(copies)):

        left_x = x_offset
        colon_x = 118
        value_x = 140

        y = height - 26

        # SKU
        c.setFont("Helvetica-Bold", 18)

        c.drawString(left_x, y, "SKU")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(sku))

        # ITEM ID
        y -= 26

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "ITEM ID")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(item_code))

        # MRP
        y -= 24

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "MRP")
        c.drawString(colon_x, y, ":")
        display_mrp = mrp
        try:
            val = float(mrp)
            if val.is_integer():
                display_mrp = int(val)
            else:
                display_mrp = f"{val:.2f}"
        except (ValueError, TypeError):
            pass
        c.drawString(value_x, y, f"Rs. {display_mrp}/-")

        # Inclusive tax text
        y -= 12

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            value_x,
            y,
            "(Inclusive of all taxes)"
        )

        # QTY (Pack Qty)
        y -= 24

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y, "QTY")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(qty))

        # EAN LABEL
        y -= 36

        c.setFont("Helvetica-Bold", 14)

        c.drawString(left_x, y + 10, "EAN barcode")
        c.drawString(colon_x, y + 10, ":")

        # BARCODE
        barcode_value = clean_barcode(barcode_data)

        barcode = code128.Code128(
            barcode_value,
            barHeight=28,
            barWidth=0.82,
        )

        barcode_x = value_x
        barcode_y = y

        barcode.drawOn(
            c,
            barcode_x,
            barcode_y,
        )

        c.setFont("Helvetica", 10)

        c.drawCentredString(
            barcode_x + (barcode.width / 2),
            barcode_y - 10,
            barcode_value,
        )

        # MONTH YEAR
        y -= 36

        c.setFont("Helvetica-Bold", 11)

        month_text = datetime.now().strftime("%b %Y").upper()

        c.drawString(
            left_x,
            y,
            f"MONTH & YEAR OF MANUFACTURE: {month_text}",
        )

        # MARKETED BY
        y -= 32

        c.setFont("Helvetica-Bold", 12)

        c.drawString(left_x, y, "MARKETED BY:")

        marketed_by = "HAIRDRAMACO INDIA PVT. LTD."

        marketed_x = 110

        c.setFont("Helvetica-Bold", 11)

        c.drawString(marketed_x, y, marketed_by)

        # ADDRESS
        y -= 18

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            left_x,
            y,
            "1001-1002, 10th floor, Kataria Arcade,"
        )

        y -= 14

        c.drawString(
            left_x,
            y,
            "Makarba, Ahmedabad, Gujarat India-380051"
        )

        # CONSUMER CARE
        y -= 22

        c.setFont("Helvetica-Bold", 10)

        c.drawString(left_x, y, "CONSUMER CARE:")

        # PHONE
        y -= 18

        c.drawString(
            left_x,
            y,
            "PH: 7228956411"
        )

        # EMAIL
        y -= 20

        c.setFont("Helvetica-Bold", 9)

        c.drawString(
            left_x,
            y,
            "E-mail: contact@hairdramacompany.com"
        )

        # COUNTRY
        y -= 18

        c.drawString(
            left_x,
            y,
            "Country of origin: INDIA"
        )

        # ========================================================
        # NEW CARTON BARCODE (BOX-...)
        # ========================================================
        y -= 45
        carton_val = clean_barcode(carton_barcode)

        from reportlab.graphics.barcode import qr
        from reportlab.graphics.shapes import Drawing
        from reportlab.graphics import renderPDF
        
        qr_size = 45
        qr_code = qr.QrCodeWidget(carton_val)
        qr_code.barWidth = qr_size
        qr_code.barHeight = qr_size
        d = Drawing(qr_size, qr_size)
        d.add(qr_code)
        renderPDF.draw(d, c, width / 2 - (qr_size / 2), y)

        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(
            width / 2,
            y - 12,
            carton_val,
        )

        c.showPage()


def draw_master_carton(
    c, width, height, product_name, mrp, sku, barcode_data, qty, carton_barcode, copies=1, x_offset=10, y_offset=10
):
    from datetime import datetime
    from reportlab.graphics.barcode import code128

    for _ in range(int(copies)):
        left_x = x_offset
        colon_x = 118
        value_x = 140
        y = height - 26

        # SKU
        c.setFont("Helvetica-Bold", 18)
        c.drawString(left_x, y, "SKU")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(sku))

        # MRP
        y -= 26
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y, "MRP")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, f"Rs. {mrp}/-")

        # Inclusive tax text
        y -= 12
        c.setFont("Helvetica-Bold", 9)
        c.drawString(value_x, y, "(Inclusive of all taxes)")

        # QTY
        y -= 24
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y, "QTY")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(qty))

        # EAN LABEL
        y -= 36
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y + 10, "EAN barcode")
        c.drawString(colon_x, y + 10, ":")

        barcode_value = clean_barcode(barcode_data)
        barcode = code128.Code128(barcode_value, barHeight=28, barWidth=0.82)
        barcode.drawOn(c, value_x, y)
        c.setFont("Helvetica", 10)
        c.drawCentredString(value_x + (barcode.width / 2), y - 10, barcode_value)

        # MONTH YEAR
        y -= 36
        c.setFont("Helvetica-Bold", 11)
        month_text = datetime.now().strftime("%b %Y").upper()
        c.drawString(left_x, y, f"MONTH & YEAR OF MANUFACTURE: {month_text}")

        # MARKETED BY
        y -= 32
        c.setFont("Helvetica-Bold", 12)
        c.drawString(left_x, y, "MARKETED BY:")
        c.setFont("Helvetica-Bold", 11)
        c.drawString(110, y, "HAIRDRAMACO INDIA PVT. LTD.")

        # ADDRESS
        y -= 18
        c.setFont("Helvetica-Bold", 9)
        c.drawString(left_x, y, "1001-1002, 10th floor, Kataria Arcade,")
        y -= 14
        c.drawString(left_x, y, "Makarba, Ahmedabad, Gujarat India-380051")

        # CONSUMER CARE
        y -= 22
        c.setFont("Helvetica-Bold", 10)
        c.drawString(left_x, y, "CONSUMER CARE:")

        y -= 18
        c.drawString(left_x, y, "PH: 7228956411")

        y -= 20
        c.setFont("Helvetica-Bold", 9)
        c.drawString(left_x, y, "E-mail: contact@hairdramacompany.com")

        y -= 18
        c.drawString(left_x, y, "Country of origin: INDIA")

        # CARTON BARCODE
        y -= 45
        carton_val = clean_barcode(carton_barcode)

        from reportlab.graphics.barcode import qr
        from reportlab.graphics.shapes import Drawing
        from reportlab.graphics import renderPDF
        
        qr_size = 45
        qr_code = qr.QrCodeWidget(carton_val)
        qr_code.barWidth = qr_size
        qr_code.barHeight = qr_size
        d = Drawing(qr_size, qr_size)
        d.add(qr_code)
        renderPDF.draw(d, c, width / 2 - (qr_size / 2), y)
        
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(width / 2, y - 12, carton_val)

        c.showPage()


def draw_amazon_master_carton(
    c, width, height, product_name, mrp, sku, item_code, barcode_data, qty, carton_barcode, copies=1, x_offset=10, y_offset=10
):
    from datetime import datetime
    from reportlab.graphics.barcode import code128

    for _ in range(int(copies)):
        left_x = x_offset
        colon_x = 118
        value_x = 140
        y = height - 26

        # SKU
        c.setFont("Helvetica-Bold", 18)
        c.drawString(left_x, y, "SKU")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(sku))

        # ITEM ID (FNSKU/ASIN)
        y -= 26
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y, "FNSKU/ASIN")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(item_code))

        # MRP
        y -= 26
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y, "MRP")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, f"Rs. {mrp}/-")

        # QTY
        y -= 24
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y, "QTY")
        c.drawString(colon_x, y, ":")
        c.drawString(value_x, y, str(qty))

        # EAN/UPC LABEL
        y -= 36
        c.setFont("Helvetica-Bold", 14)
        c.drawString(left_x, y + 10, "Barcode")
        c.drawString(colon_x, y + 10, ":")

        barcode_value = clean_barcode(barcode_data)
        barcode = code128.Code128(barcode_value, barHeight=28, barWidth=0.82)
        barcode.drawOn(c, value_x, y)
        c.setFont("Helvetica", 10)
        c.drawCentredString(value_x + (barcode.width / 2), y - 10, barcode_value)

        # MONTH YEAR
        y -= 36
        c.setFont("Helvetica-Bold", 11)
        month_text = datetime.now().strftime("%b %Y").upper()
        c.drawString(left_x, y, f"MONTH & YEAR OF MANUFACTURE: {month_text}")

        # MARKETED BY
        y -= 32
        c.setFont("Helvetica-Bold", 12)
        c.drawString(left_x, y, "MARKETED BY:")
        c.setFont("Helvetica-Bold", 11)
        c.drawString(110, y, "HAIRDRAMACO INDIA PVT. LTD.")

        # ADDRESS
        y -= 18
        c.setFont("Helvetica-Bold", 9)
        c.drawString(left_x, y, "1001-1002, 10th floor, Kataria Arcade,")
        y -= 14
        c.drawString(left_x, y, "Makarba, Ahmedabad, Gujarat India-380051")

        # CONSUMER CARE
        y -= 22
        c.setFont("Helvetica-Bold", 10)
        c.drawString(left_x, y, "CONSUMER CARE:")

        y -= 18
        c.drawString(left_x, y, "PH: 7228956411")

        y -= 20
        c.setFont("Helvetica-Bold", 9)
        c.drawString(left_x, y, "E-mail: contact@hairdramacompany.com")

        y -= 18
        c.drawString(left_x, y, "Country of origin: INDIA")

        # CARTON BARCODE
        y -= 45
        carton_val = clean_barcode(carton_barcode)

        from reportlab.graphics.barcode import qr
        from reportlab.graphics.shapes import Drawing
        from reportlab.graphics import renderPDF
        
        qr_size = 45
        qr_code = qr.QrCodeWidget(carton_val)
        qr_code.barWidth = qr_size
        qr_code.barHeight = qr_size
        d = Drawing(qr_size, qr_size)
        d.add(qr_code)
        renderPDF.draw(d, c, width / 2 - (qr_size / 2), y)
        
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(width / 2, y - 12, carton_val)

        c.showPage()


def draw_multi_sku_master_carton(
    c, width, height, items_list, carton_barcode, project_name="", copies=1, x_offset=10, y_offset=10
):
    from datetime import datetime
    from reportlab.graphics.barcode import qr
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics import renderPDF

    max_items = 5
    total_items = len(items_list)
    if total_items == 0:
        total_items = 1
        items_list = [{"sku": "N/A", "qty": 0}]
    
    pages = max(1, (total_items + max_items - 1) // max_items)
    month_text = datetime.now().strftime("%b %Y").upper()
    
    for _ in range(int(copies)):
        for page in range(pages):
            start_idx = page * max_items
            end_idx = min(start_idx + max_items, total_items)
            page_items = items_list[start_idx:end_idx]

            # --- PROJECT NAME ---
            c.setFont("Helvetica-Bold", 14)
            c.drawCentredString(width / 2, height - y_offset - 5, project_name)

            upper_border_y_top = height - y_offset - 25
            
            # --- Table Header ---
            y = upper_border_y_top - 18
            c.setFont("Helvetica-Bold", 14)
            c.drawString(x_offset + 10, y, "SKU")
            c.drawRightString(width - x_offset - 10, y, "QTY")
            
            y -= 8
            c.line(x_offset, y, width - x_offset, y)
            
            # --- Table Items ---
            y -= 16
            c.setFont("Helvetica-Bold", 12)
            for item in page_items:
                sku_str = str(item.get("sku", ""))
                if len(sku_str) > 28:
                    sku_str = sku_str[:25] + "..."
                c.drawString(x_offset + 10, y, sku_str)
                c.drawRightString(width - x_offset - 10, y, str(item.get("qty", "")))
                y -= 24
            
            # Fixed Y coordinate for details section to ensure consistent layout
            y = 220
            c.line(x_offset, y, width - x_offset, y)
            
            # --- CONSUMER CARE ---
            y -= 12
            c.setFont("Helvetica-Bold", 9)
            c.drawString(x_offset + 10, y, "CONSUMER CARE")
            
            y -= 12
            c.setFont("Helvetica", 9)
            c.drawString(x_offset + 10, y, "PH: 7228956411   |   E-mail: contact@hairdramacompany.com")
            
            y -= 12
            c.drawString(x_offset + 10, y, "Website: https://hairdramacompany.com")
            
            y -= 8
            c.line(x_offset, y, width - x_offset, y)
            
            # --- COUNTRY OF ORIGIN ---
            y -= 12
            c.setFont("Helvetica-Bold", 9)
            c.drawString(x_offset + 10, y, "COUNTRY OF ORIGIN")
            
            y -= 12
            c.setFont("Helvetica-Bold", 11)
            c.drawString(x_offset + 10, y, "INDIA")
            
            upper_border_y_bottom = y - 8
            # Draw outer border for the upper details
            c.rect(x_offset, upper_border_y_bottom, width - 2 * x_offset, upper_border_y_top - upper_border_y_bottom)
            
            # QR CODE
            qr_size = 55
            qr_y = upper_border_y_bottom - qr_size - 10
            carton_val = clean_barcode(carton_barcode)
            
            qr_code = qr.QrCodeWidget(carton_val)
            qr_code.barWidth = qr_size
            qr_code.barHeight = qr_size
            d = Drawing(qr_size, qr_size)
            d.add(qr_code)
            
            renderPDF.draw(d, c, width / 2 - (qr_size / 2), qr_y)
            
            c.setFont("Helvetica-Bold", 12)
            c.drawCentredString(width / 2, qr_y - 15, carton_val)
            
            if pages > 1:
                c.setFont("Helvetica", 8)
                c.drawRightString(width - x_offset, 10, f"Page {page + 1} of {pages}")

            c.showPage()


def draw_sample_label(
    c,
    width,
    height,
    sku,
    product_name,
    category=None,
    copies=1,
    make="HandCrafted"
):
    """
    Sample Label Layout matching user specification:

             SAMPLE
    Name of the sample product
       Make: HandCrafted
         SKU: SSCN-0153
    """
    for _ in range(int(copies)):
        center_x = width / 2
        margin = 10
        usable_width = width - (margin * 2)

        # Proportional vertical distribution across label height
        y1 = height * 0.76
        y2 = height * 0.56
        y3 = height * 0.36
        y4 = height * 0.16

        # 1. SAMPLE (Top Title)
        sample_font_size = min(26.0, height * 0.18)
        c.setFont("Helvetica-Bold", sample_font_size)
        c.drawCentredString(center_x, y1, "SAMPLE")

        # 2. Product Name
        prod_text = str(product_name or "").strip()
        name_font_size = min(13.0, height * 0.09)
        while name_font_size > 7 and stringWidth(prod_text, "Helvetica-Bold", name_font_size) > usable_width:
            name_font_size -= 0.5
        c.setFont("Helvetica-Bold", name_font_size)
        c.drawCentredString(center_x, y2, prod_text)

        # 3. Make: HandCrafted
        make_val = str(make or "Handcrafted").strip()
        make_text = f"Make: {make_val}"
        make_font_size = min(13.5, height * 0.095)
        while make_font_size > 7 and stringWidth(make_text, "Helvetica-Bold", make_font_size) > usable_width:
            make_font_size -= 0.5
        c.setFont("Helvetica-Bold", make_font_size)
        c.drawCentredString(center_x, y3, make_text)

        # 4. SKU: <sku>
        sku_str = str(sku or "").strip()
        sku_text = f"SKU: {sku_str}"
        sku_font_size = min(16.0, height * 0.11)
        while sku_font_size > 8 and stringWidth(sku_text, "Helvetica-Bold", sku_font_size) > usable_width:
            sku_font_size -= 0.5
        c.setFont("Helvetica-Bold", sku_font_size)
        c.drawCentredString(center_x, y4, sku_text)

        c.showPage()



