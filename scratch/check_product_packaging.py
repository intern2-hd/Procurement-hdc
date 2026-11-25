import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

ids = [14877, 14875, 11173, 14873, 14876, 14896]
cur.execute("""
    SELECT pp.id, p_parent.sku as parent_sku, p_pack.id as pack_id, p_pack.sku as pack_sku, p_pack.name as pack_name,
           p_pack.type, pp.quantity, pp.channel, p_pack.available_stock, p_pack.unit_of_measure
    FROM product_packaging pp
    JOIN products p_parent ON pp.parent_product_id = p_parent.id
    JOIN products p_pack ON pp.packaging_sku_id = p_pack.id
    WHERE pp.parent_product_id = ANY(%s)
""", (ids,))
rows = cur.fetchall()
print("product_packaging rows:", len(rows))
for r in rows:
    print(" ", r)

# Check npd_ticket_costings packaging_components
cur.execute("SELECT id, npd_ticket_id, packaging_components FROM npd_ticket_costings WHERE npd_ticket_id = 11")
print("\nnpd_ticket_costings packaging_components:", cur.fetchall())

cur.close()
conn.close()
