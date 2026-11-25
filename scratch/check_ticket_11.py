import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

set_id = 14877
print(f"Checking all references to SET-0399 (ID: {set_id}):")

# 1. product_bom where component_id = set_id OR parent_id = set_id
cur.execute("SELECT * FROM product_bom WHERE parent_id = %s OR component_id = %s", (set_id, set_id))
print("product_bom rows:", cur.fetchall())

# 2. bom_materials where parent_id = set_id OR component_id = set_id
cur.execute("SELECT * FROM bom_materials WHERE parent_id = %s OR component_id = %s", (set_id, set_id))
print("bom_materials rows:", cur.fetchall())

# 3. product_bombing where product_id = set_id OR sku ILIKE 'SET-0399'
cur.execute("SELECT * FROM product_bombing WHERE product_id = %s OR sku ILIKE 'SET-0399'", (set_id,))
print("product_bombing rows:", cur.fetchall())

# 4. Check what BOM components each of the 6 products has:
skus = ['PER-0003', 'CHM-0072', 'PER-0015', 'CAN-0005', 'SET-0399', 'PHDC0138']
for sku in skus:
    cur.execute("SELECT id, sku, name, type FROM products WHERE sku = %s", (sku,))
    p = cur.fetchone()
    if p:
        pid = p[0]
        cur.execute("SELECT count(*) FROM product_bom WHERE parent_id = %s", (pid,))
        pb_cnt = cur.fetchone()[0]
        cur.execute("SELECT count(*) FROM bom_materials WHERE parent_id = %s", (pid,))
        bm_cnt = cur.fetchone()[0]
        cur.execute("SELECT count(*) FROM product_bombing WHERE product_id = %s", (pid,))
        pbg_cnt = cur.fetchone()[0]
        print(f"SKU {sku} (ID {pid}): product_bom={pb_cnt}, bom_materials={bm_cnt}, product_bombing={pbg_cnt}")

# 5. Check if there is another table linking bundle items or NPD ticket skus
cur.execute("""
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name LIKE '%npd%'
""")
print("\nNPD tables:", cur.fetchall())

cur.execute("""
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' AND (table_name LIKE '%bom%' OR table_name LIKE '%bundle%' OR table_name LIKE '%component%')
""")
print("\nBOM/Bundle tables:", cur.fetchall())

cur.close()
conn.close()
