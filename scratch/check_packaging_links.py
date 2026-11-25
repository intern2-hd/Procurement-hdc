import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

cur.execute("""
    SELECT p.sku, pr.id, spb.qty
    FROM sku_pr_bifurcation spb
    JOIN products p ON spb.skuid = p.id
    JOIN pr ON spb.prid = pr.id
    WHERE p.id IN (14896, 14897, 14918)
""")
print("PRs for packaging SKUs:")
for r in cur.fetchall():
    print(" ", r)

cur.execute("SELECT COUNT(*) FROM ticket_sku_packaging")
print("\nticket_sku_packaging count:", cur.fetchone()[0])

cur.execute("""
    SELECT id, sku, name, type, available_stock, npd_ticket_id
    FROM products
    WHERE type = 'packaging' AND id >= 14870
    ORDER BY id
""")
print("\nRecent packaging products (id >= 14870):")
for r in cur.fetchall():
    print(" ", r)

cur.close()
conn.close()
