import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

# Check if PLBL0011 or PLBL0012 appear in any BOM, PR, PO, or Ticket tables
for pid, sku in [(14897, 'PLBL0011'), (14918, 'PLBL0012'), (14896, 'PHDC0138')]:
    cur.execute("SELECT id, parent_id, qty_per_unit FROM bom_materials WHERE component_id = %s", (pid,))
    bm = cur.fetchall()
    cur.execute("SELECT id, prid, qty FROM sku_pr_bifurcation WHERE skuid = %s", (pid,))
    prs = cur.fetchall()
    print(f"{sku} ({pid}): bom_materials={bm}, prs={prs}")

# Check all columns of npd_ticket_costings for ticket 11
cur.execute("SELECT id, npd_ticket_id, quantity, status, product_components, packaging_components FROM npd_ticket_costings WHERE npd_ticket_id = 11")
row = cur.fetchone()
print("\nCosting product_components count:", len(row[4]) if row and row[4] else 0)
print("Costing packaging_components:", row[5] if row else None)

cur.close()
conn.close()

