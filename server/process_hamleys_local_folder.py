import os
import sys
import re
from datetime import datetime, timedelta
from uuid import uuid4

# Initialize core server context
import core.server
from core import app, db
from core.models.user.user import User
from core.models.product.product import Product
from core.models.Project.HamleysStores import HamleysStore
from core.models.Project.States import State
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Hamleys_file import HamleysFile, HamleysFileItem
from core.models.Project.Notification_ticket import TicketNotification
from core.libs.helpers import extract_hamleys_po_data, get_ist_now
from core.libs.one_drive import upload_file_by_id, get_token, get_public_link
from core.apis.project.Hamleys_file_processing import resolve_hamleys_store_and_location


def process_folder(folder_path, owner_id=11, deadline_days=7, location="Ahmedabad", department="collection"):
    if not os.path.exists(folder_path):
        print(f"\n❌ Error: Directory '{folder_path}' does not exist.")
        sys.exit(1)

    pdf_files = [f for f in os.listdir(folder_path) if f.lower().endswith(".pdf")]
    pdf_files.sort()

    if not pdf_files:
        print(f"\n⚠️ No PDF files found in '{folder_path}'.")
        sys.exit(0)

    print(f"\n" + "=" * 80)
    print(f"📦 HAMLEYS PO AUTOMATED BATCH INGESTION")
    print(f"📁 Folder: {folder_path}")
    print(f"📄 Found {len(pdf_files)} PDF file(s)")
    print(f"👤 Ticket Owner ID: {owner_id} | 📅 Deadline: +{deadline_days} days | 🏢 Location: {location}")
    print("=" * 80 + "\n")

    deadline_date = (get_ist_now() + timedelta(days=deadline_days)).date()
    token = get_token()

    processed_count = 0
    skipped_count = 0

    with app.app_context():
        for idx, filename in enumerate(pdf_files, 1):
            file_path = os.path.join(folder_path, filename)
            print(f"[{idx}/{len(pdf_files)}] Processing: {filename} ...")

            try:
                # 1. Extract PO Data
                extracted_data = extract_hamleys_po_data(file_path)
                header_info = extracted_data.get("header", {})
                item_rows = extracted_data.get("items", [])

                if not item_rows or len(item_rows) == 0:
                    print(f"\n❌ STOPPED on file: {filename}")
                    print(f"   Issue: No line items or table rows could be extracted from page 2+.")
                    print(f"   Resolution: Ensure this PDF contains tabular Hamleys PO items with article numbers and EAN barcodes.")
                    sys.exit(1)

                # 2. Extract PO Number
                po_number = header_info.get("external_no")
                if not po_number:
                    po_fn_match = re.search(r"\b(5\d{7,9})\b", filename)
                    if po_fn_match:
                        po_number = po_fn_match.group(1)
                    else:
                        po_fn_match2 = re.search(r"\b(\d{7,10})\b", filename)
                        if po_fn_match2:
                            po_number = po_fn_match2.group(1)

                if not po_number:
                    print(f"\n❌ STOPPED on file: {filename}")
                    print(f"   Issue: Could not extract PO Number from PDF header or filename.")
                    print(f"   Resolution: Ensure header text has 'PO NO.: <number>' or rename file to include the PO number.")
                    sys.exit(1)

                # 3. Duplicate Check (only skip if ticket is active)
                existing_file_items = HamleysFileItem.query.filter_by(external_order_number=str(po_number)).all()
                active_ticket = None
                for item in existing_file_items:
                    if item.file and item.file.ticket_id:
                        t = db.session.get(Ticket, item.file.ticket_id)
                        if t:
                            t_status = (t.status or "").strip().lower()
                            t_state = (t.state or "").strip().lower()
                            if t_status not in ["completed", "closed", "cancelled"] and t_state not in ["completed", "closed", "cancelled"]:
                                active_ticket = t
                                break

                if active_ticket:
                    existing_tid = active_ticket.project_id
                    print(f"   ⚠️ SKIPPED: Hamleys PO #{po_number} is already active as Ticket #{existing_tid} (Status: {active_ticket.status}).\n")
                    skipped_count += 1
                    continue

                # 4. Barcode Validation against Product Master
                missing_barcodes = []
                processed_rows = []

                for row in item_rows:
                    ean = str(row.get("ean_code") or "").strip()
                    art_no = str(row.get("article_no") or "").strip()

                    prod = Product.query.filter(Product.barcode == ean).first() if ean else None
                    if not prod and ean:
                        prod = Product.query.filter(db.func.trim(Product.barcode) == ean).first()
                    if not prod and art_no:
                        prod = Product.query.filter(Product.sku == art_no).first()
                    if not prod and art_no:
                        prod = Product.query.filter(db.func.trim(Product.sku) == art_no).first()

                    if not prod:
                        missing_barcodes.append({"ean_code": ean, "article_no": art_no})
                    else:
                        def safe_float(v):
                            try:
                                return float(str(v).replace(",", "").strip()) if v else 0.0
                            except ValueError:
                                return 0.0

                        base_cost = safe_float(row.get("base_cost"))
                        raw_tax = row.get("tax_rate") or row.get("igst_percent")
                        tax_rate = safe_float(raw_tax) if raw_tax is not None else 0.0
                        if tax_rate <= 0:
                            tax_rate = 18.0
                        tax_value = (base_cost * tax_rate) / 100.0
                        final_unit_price = round(base_cost + tax_value, 2)
                        qty_val = safe_float(row.get("qty"))
                        mrp_val = safe_float(row.get("mrp"))

                        processed_rows.append({
                            "product": prod,
                            "sku_id": prod.id,
                            "ean_code": ean,
                            "article_no": art_no,
                            "qty": qty_val,
                            "mrp": mrp_val,
                            "base_cost": base_cost,
                            "tax_rate": tax_rate,
                            "final_unit_price": final_unit_price,
                        })

                if missing_barcodes:
                    print(f"\n❌ STOPPED on file: {filename}")
                    missing_unique = list({m["ean_code"]: m for m in missing_barcodes if m["ean_code"]}.values())
                    print(f"   Issue: {len(missing_unique)} product barcode(s) not found in Product Master:")
                    for m in missing_unique[:5]:
                        print(f"      • EAN Barcode: '{m['ean_code']}' (Article No: '{m['article_no']}')")
                    if len(missing_unique) > 5:
                        print(f"      ... and {len(missing_unique) - 5} more.")
                    print(f"   Resolution: Add these products/barcodes to Product Master in the database, then re-run to continue.\n")
                    sys.exit(1)

                # 5. Resolve Store, City, State
                matched_store, matched_state, matched_city = resolve_hamleys_store_and_location(
                    header_info, original_filename=filename
                )

                if not matched_store:
                    extracted_store_title = header_info.get("store_name")
                    if extracted_store_title:
                        existing = HamleysStore.query.filter(
                            HamleysStore.store_name.ilike(f"%{extracted_store_title}%")
                        ).first()

                        if existing:
                            matched_store = existing
                        else:
                            site_code = header_info.get("site_code")
                            inherited_code = None
                            gst_no_clean = (header_info.get("gst_no") or "").strip().upper()
                            if gst_no_clean:
                                same_gst = HamleysStore.query.filter_by(gst_no=gst_no_clean).filter(HamleysStore.store_code != None).first()
                                if same_gst and same_gst.store_code:
                                    inherited_code = same_gst.store_code
                                else:
                                    STATE_GST_CUSTOMER_CODE_MAP = {
                                        "33": "1000078",  # Tamil Nadu
                                        "27": "1000082",  # Maharashtra
                                        "07": "1000055",  # Delhi
                                        "06": "1000085",  # Haryana
                                        "09": "1000059",  # Uttar Pradesh
                                        "36": "1000065",  # Telangana
                                        "19": "1000071",  # West Bengal
                                        "04": "1000057",  # Chandigarh
                                        "29": "1000080",  # Karnataka
                                    }
                                    gst_prefix = gst_no_clean[:2]
                                    inherited_code = STATE_GST_CUSTOMER_CODE_MAP.get(gst_prefix)

                            matched_store = HamleysStore(
                                store_name=extracted_store_title,
                                store_code=inherited_code or site_code,
                                gst_no=header_info.get("gst_no")
                            )
                            db.session.add(matched_store)
                            db.session.flush()

                if not matched_store:
                    print(f"\n❌ STOPPED on file: {filename}")
                    print(f"   Issue: Could not automatically detect Hamleys Store.")
                    print(f"   Extracted Store Header: '{header_info.get('store_name')}'")
                    print(f"   Extracted Address: '{header_info.get('ship_address')}'")
                    print(f"   Resolution: Please add or verify store keywords in Hamleys Stores master.\n")
                    sys.exit(1)

                if not matched_state and matched_store:
                    _, matched_state, matched_city = resolve_hamleys_store_and_location(
                        {"store_name": matched_store.store_name, "ship_address": header_info.get("ship_address")},
                        original_filename=filename
                    )

                store_name = matched_store.store_name or "Store"
                state_id = matched_state.id if matched_state else None
                state_name = matched_state.state_name if matched_state else None
                city_name = matched_city or "Mumbai"

                total_qty = sum(r["qty"] for r in processed_rows)
                total_amount = header_info.get("net_amount") or sum(r["qty"] * r["final_unit_price"] for r in processed_rows)

                # 6. Create Ticket
                ticket = Ticket(
                    requester_id=owner_id,
                    created_by=owner_id,
                    updated_by=owner_id,
                    project_name=f"Hamleys {store_name} - PO {po_number}",
                    owner_id=owner_id,
                    ticket_type="Bulk",
                    channel="Hamleys-Stores",
                    assigned_department=department,
                    location=location,
                    deadline_date=deadline_date,
                    shipped_to_state_id=state_id,
                    shipped_to_city=city_name,
                    hamleys_store_id=matched_store.id,
                    qty=int(total_qty),
                    status="Raised",
                    state="raised",
                )
                db.session.add(ticket)
                db.session.flush()

                # 7. Upload file to Azure blob / storage
                ext = filename.rsplit(".", 1)[1].lower()
                unique_name = f"{uuid4().hex}.{ext}"
                view_url = f"hamleys_files/ticket_{ticket.project_id}/file_path/{unique_name}"
                try:
                    item_id = upload_file_by_id(
                        access_token=token,
                        folder_id=folder_id,
                        file_path=file_path,
                        file_name=unique_name,
                    )
                    view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
                except Exception as up_err:
                    print(f"   [Storage Upload Note]: {up_err}. Using fallback path.")

                file_record = HamleysFile(
                    ticket_id=ticket.project_id,
                    file_path=view_url,
                    original_filename=filename,
                    uploaded_by=owner_id,
                )
                db.session.add(file_record)
                db.session.flush()

                # 8. Create HamleysFileItem records
                for r in processed_rows:
                    item = HamleysFileItem(
                        file_id=file_record.id,
                        ean_code=r["ean_code"],
                        article_no=r["article_no"],
                        sku_id=r["sku_id"],
                        qty=r["qty"],
                        mrp=r["mrp"],
                        unit_rate=r["base_cost"],
                        igst_rate=r["tax_rate"],
                        final_unit_price=r["final_unit_price"],
                        external_order_number=str(po_number),
                        store_name=header_info.get("store_name") or matched_store.store_name,
                        store_code=(matched_store.store_code if matched_store else None) or header_info.get("site_code"),
                        ship_address=header_info.get("ship_address"),
                        ship_pincode=header_info.get("pincode"),
                        ship_city=city_name,
                        ship_state=state_name,
                        gst_no=header_info.get("gst_no"),
                        net_amount=header_info.get("net_amount"),
                    )
                    db.session.add(item)

                # 9. Populate TicketSku table
                sku_qty_agg = {}
                for r in processed_rows:
                    s_id = r["sku_id"]
                    sku_qty_agg[s_id] = sku_qty_agg.get(s_id, 0) + int(r["qty"])

                for s_id, s_qty in sku_qty_agg.items():
                    ts = TicketSku(
                        ticket_id=ticket.project_id,
                        sku_id=s_id,
                        qty=s_qty,
                    )
                    db.session.add(ts)

                # 10. Audit log & notification
                user_obj = db.session.get(User, owner_id)
                creator_email = user_obj.email if user_obj else "System"
                ticket.add_log(
                    f"Auto-created from Hamleys PO {po_number} ({filename}) with {len(processed_rows)} line items. {len(sku_qty_agg)} unique SKUs linked to TicketSku.",
                    creator_email,
                )

                notification = TicketNotification(
                    ticket_id=ticket.project_id,
                    recipient_id=ticket.owner_id,
                    sender_id=owner_id,
                    event_type="TICKET_ASSIGNED",
                    title=f"New Hamleys Ticket: {ticket.project_name}",
                    message=f"Ticket #{ticket.project_id} (PO #{po_number}) created with {len(sku_qty_agg)} SKUs.",
                )
                db.session.add(notification)

                db.session.commit()
                processed_count += 1
                print(f"   ✅ SUCCESS: Created Ticket #{ticket.project_id} | Store: {store_name} | {len(processed_rows)} items | {len(sku_qty_agg)} SKUs | {int(total_qty)} Qty\n")

            except Exception as e:
                db.session.rollback()
                print(f"\n❌ FAILED on file: {filename}")
                print(f"   Error: {str(e)}")
                print(f"   Resolution: Check file permissions, network connectivity to storage, or database.\n")
                sys.exit(1)

    print("\n" + "=" * 80)
    print(f"🎉 BATCH PROCESSING COMPLETE!")
    print(f"   • Total Files Processed: {processed_count}")
    print(f"   • Skipped (Duplicates): {skipped_count}")
    print(f"   • All created tickets are now active under 'Bulk' / 'Hamleys-Stores' with SKUs linked.")
    print("=" * 80 + "\n")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python process_hamleys_local_folder.py <folder_path> [owner_id] [deadline_days]")
        print("Example: python process_hamleys_local_folder.py \"C:\\Users\\Utsav\\Downloads\\Hamleys_POs\" 11 7")
        sys.exit(1)

    target_folder = sys.argv[1]
    owner = int(sys.argv[2]) if len(sys.argv) > 2 else 11
    days = int(sys.argv[3]) if len(sys.argv) > 3 else 7

    process_folder(target_folder, owner_id=owner, deadline_days=days)
