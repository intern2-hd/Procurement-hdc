import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

# Check all npd_tickets that have costing packaging_components
cur.execute("SELECT npd_ticket_id, jsonb_array_length(packaging_components::jsonb) FROM npd_ticket_costings WHERE packaging_components IS NOT NULL")
print("Tickets with costing packaging_components:", cur.fetchall())

# Check all products with type='packaging' and npd_ticket_id IS NOT NULL
cur.execute("SELECT id, sku, name, npd_ticket_id FROM products WHERE type = 'packaging' AND npd_ticket_id IS NOT NULL")
print("Packaging products with npd_ticket_id:", cur.fetchall())

# Check bom_materials where component is packaging for any npd ticket main_product_id
cur.execute("""
    SELECT t.id, t.project_name, p_comp.sku, p_comp.name
    FROM npd_tickets t
    JOIN bom_materials bm ON t.main_product_id = bm.parent_id
    JOIN products p_comp ON bm.component_id = p_comp.id
    WHERE p_comp.type = 'packaging'
""")
print("Packaging components in bom_materials of NPD main products:", cur.fetchall())

cur.close()
conn.close()

