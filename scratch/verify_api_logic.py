import os
from dotenv import load_dotenv

# Test logic directly
import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

ticket_id = 11

cur.execute("SELECT id, project_name, main_product_id FROM npd_tickets WHERE id = %s", (ticket_id,))
ticket = cur.fetchone()
print(f"Ticket: ID={ticket[0]}, Project={ticket[1]}, Main Product ID={ticket[2]}")

main_id = ticket[2]
cur.execute("SELECT id, sku, name, type FROM products WHERE id = %s", (main_id,))
main_p = cur.fetchone()
print(f"Main Product: ID={main_p[0]}, SKU={main_p[1]}, Name={main_p[2]}")

# Fetch BOM components of main product
cur.execute("""
    SELECT bm.component_id, p.sku, p.name, p.type, bm.qty_per_unit, bm.uom, p.available_stock
    FROM bom_materials bm
    JOIN products p ON bm.component_id = p.id
    WHERE bm.parent_id = %s
    ORDER BY p.sku
""", (main_id,))
comps = cur.fetchall()
print(f"\nBOM Components under {main_p[1]} ({len(comps)} items):")
for c in comps:
    print(f"  Component: {c[1]} - {c[2]} ({c[3]}) | Ratio: {c[4]} {c[5]} | Stock: {c[6]}")
    # Check sub-BOM
    cur.execute("""
        SELECT bm.component_id, p.sku, p.name, p.type, bm.qty_per_unit, bm.uom
        FROM bom_materials bm
        JOIN products p ON bm.component_id = p.id
        WHERE bm.parent_id = %s
    """, (c[0],))
    subs = cur.fetchall()
    if subs:
        print(f"    -> Sub-BOM ({len(subs)} items): {', '.join(s[1] for s in subs)}")

cur.close()
conn.close()

