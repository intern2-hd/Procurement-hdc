import psycopg2

uri = "postgresql://postgres.cohyufesfluukopdlmwj:asdfghjklzxcvbnm121234567876@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
conn.autocommit = True
cur = conn.cursor()

print("1. Adding main_product_id column to npd_tickets on dev DB...")
cur.execute("""
    ALTER TABLE npd_tickets 
    ADD COLUMN IF NOT EXISTS main_product_id INTEGER REFERENCES products(id);
""")
print("Column added successfully on dev DB.")

cur.close()
conn.close()

