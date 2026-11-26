import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

cur.execute("SELECT COUNT(*) FROM product_packaging")
print("Total product_packaging rows:", cur.fetchone()[0])

cur.execute("""
    SELECT pp.parent_product_id, p_parent.sku, p_pack.sku, p_pack.name, pp.channel, pp.quantity
    FROM product_packaging pp
    JOIN products p_parent ON pp.parent_product_id = p_parent.id
    JOIN products p_pack ON pp.packaging_sku_id = p_pack.id
    LIMIT 15
""")
print("Sample product_packaging rows:")
for r in cur.fetchall():
    print(" ", r)

# Check products with type = 'packaging' linked to ticket 11 or in bom_materials of SET-0399/components
cur.execute("""
    SELECT id, sku, name, type, available_stock, npd_ticket_id
    FROM products
    WHERE npd_ticket_id = 11 OR sku ILIKE '%PHDC0138%' OR name ILIKE '%Glitterati%' OR name ILIKE '%Gliterrati%'
""")
print("\nRelated products:")
for r in cur.fetchall():
    print(" ", r)

cur.close()
conn.close()

