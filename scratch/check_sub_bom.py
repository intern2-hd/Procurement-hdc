import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

for pid in [14873, 14875]:
    cur.execute("""
        SELECT bm.id, bm.parent_id, p_parent.sku, bm.component_id, p_comp.sku, p_comp.name, p_comp.type, bm.qty_per_unit, bm.uom
        FROM bom_materials bm
        JOIN products p_parent ON bm.parent_id = p_parent.id
        JOIN products p_comp ON bm.component_id = p_comp.id
        WHERE bm.parent_id = %s
    """, (pid,))
    rows = cur.fetchall()
    print(f"BOM for parent_id {pid}:")
    for r in rows:
        print(" ", r)

cur.close()
conn.close()

