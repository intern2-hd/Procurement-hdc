import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

# Check po_lines for CAN-0005 or PO/G/26-27/NOV068
cur.execute("SELECT id, po_number, sku, promised_qty FROM po_lines WHERE sku ILIKE '%CAN-0005%' OR po_number ILIKE '%NOV068%'")
print("po_lines:", cur.fetchall())

cur.execute("SELECT id, po_number, vendor, po_date FROM purchase_orders WHERE po_number ILIKE '%NOV068%'")
print("purchase_orders:", cur.fetchall())

# Check all tables having 'NOV068' or pr 2172 or rfq 2075 or po 2712
cur.execute("""
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' AND (table_name LIKE '%po%' OR table_name LIKE '%rfq%' OR table_name LIKE '%gate%' OR table_name LIKE '%grn%' OR table_name LIKE '%pr%')
""")
print("Procurement tables:", [r[0] for r in cur.fetchall()])

cur.close()
conn.close()

