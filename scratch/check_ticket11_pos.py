import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

# Check all SkuPRBifurcation + MR + GateEntry + PoInvoice for Ticket 11 SKUs & sub-components
sku_ids = [14876, 14875, 11173, 14873, 14896, 14916, 14881, 14880, 11172, 9982, 11187, 14872, 11920, 11250]
cur.execute("""
    SELECT p.sku, spb.prid, spb.qty, spb.rfqid, spb.mrid, m.po_number, m.po_created_date, m.po_released_date, m.po_due_date, m.revised_po_due_date, m.po_drive_id, u.name, u.email
    FROM sku_pr_bifurcation spb
    JOIN products p ON spb.skuid = p.id
    LEFT JOIN mr m ON spb.mrid = m.id
    LEFT JOIN users u ON m.vendor_code = u.id
    WHERE spb.skuid = ANY(%s)
    ORDER BY spb.prid DESC
""", (sku_ids,))
rows = cur.fetchall()
print("SkuPRBifurcation + MR:")
for r in rows:
    print(" ", r)

po_nums = list({r[5] for r in rows if r[5]})
if po_nums:
    cur.execute('SELECT order_number, item_name, party_name, ordered_quantity, balance_quantity, due_on, revised_due_on, is_open FROM "OpenPurchaseOrder" WHERE order_number = ANY(%s)', (po_nums,))
    print("\nOpenPurchaseOrder:", cur.fetchall())

    cur.execute("SELECT id, gate_entry_no, po_number, in_time, status, grn_number FROM gate_entries WHERE po_number = ANY(%s)", (po_nums,))
    print("\ngate_entries:", cur.fetchall())

    cur.execute("SELECT id, order_number, gate_entry_id, grn_number, grn_date, purchase_booking_number, purchase_booking_date FROM po_invoice WHERE order_number = ANY(%s)", (po_nums,))
    print("\npo_invoice:", cur.fetchall())

mr_ids = list({r[4] for r in rows if r[4]})
if mr_ids:
    cur.execute("SELECT * FROM mr_delivery_timeline WHERE mr_id = ANY(%s)", (mr_ids,))
    print("\nmr_delivery_timeline:", cur.fetchall())

cur.close()
conn.close()
