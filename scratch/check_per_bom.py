import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

per_id = 11173
cur.execute("SELECT * FROM product_bom WHERE parent_id = %s", (per_id,))
print("product_bom for PER-0003:", cur.fetchall())

cur.execute("SELECT * FROM product_bombing WHERE product_id = %s", (per_id,))
print("product_bombing for PER-0003:", cur.fetchall())

cur.execute("SELECT * FROM bom_materials WHERE parent_id = %s", (per_id,))
print("bom_materials for PER-0003:", cur.fetchall())

cur.close()
conn.close()

