import csv
import io
from flask import Response
from sqlalchemy import text

from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError


def bulk_export_products():
    """
    Optimized product export with better performance and error handling
    """
    try:
        # Single SQL Query Approach (Most Efficient)
        return _export_with_single_query()
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


def _export_with_single_query():
    """
    Most efficient approach using a single SQL query with JOINs
    """
    # Single query to get all data with JOINs
    query = text(
        """
        SELECT
            p.sku,
            p.fnsku,
            p.name,
            p.mrp,
            p.cop,
            p.description,
            p.remark,
            p.barcode,
            p.myntra_style_id,
            p.myntra_sjit_style_id,
            p.asin,
            p.nykaa_style_id,
            p.nykaa_fashion_style_id,
            p.image_url,
            p.color,
            p.calculated_mrp,
            p.landing_price,
            p.cogs,
            p.unit_of_measure,
            p.material,
            p.weight,
            p.height_dimension,
            p.width_dimension,
            p.length_dimension,
            p.vendor_lead_time,
            p.moq,
            p.status,
            p.type,
            p.value,
            p.utilization,
            p.min_stock,
            p.max_stock,
            p.available_stock,
            p.daily_run_rate,
            p.asp,
            p.bin,
            c.name as classification,
            cat.code as category,
            sub_cat.code as sub_category,
            rm_cat.code as rm_category,
            s.name as size,
            h.code as hsn,
            mpt.name as main_product_type,
            -- Aggregate tags and fabrics
            STRING_AGG(DISTINCT t.name, ',') as tag_names,
            STRING_AGG(DISTINCT t.owners, ',') as tag_owners,
            STRING_AGG(DISTINCT f.name, ',') as fabric_names,
            STRING_AGG(DISTINCT v.name, ',') as preferred_vendors,
            STRING_AGG(DISTINCT proc_types.name, ',') as procurement_types
        FROM products p
        LEFT JOIN classifications c ON p.classification = c.id
        LEFT JOIN product_category cat ON p.category = cat.id
        LEFT JOIN product_sub_category sub_cat ON p.sub_category = sub_cat.id
        LEFT JOIN raw_material_category rm_cat ON p.rm_category_id = rm_cat.id
        LEFT JOIN product_size s ON p.size = s.id
        LEFT JOIN hsn_code h ON p.hsn = h.id
        LEFT JOIN main_product_types mpt ON p.main_product_type_id = mpt.id
        LEFT JOIN product_tags pt ON p.id = pt.product_id
        LEFT JOIN tags t ON pt.tag_id = t.id
        LEFT JOIN product_fabrics pf ON p.id = pf.product_id
        LEFT JOIN fabrics f ON pf.fabric_id = f.id
        LEFT JOIN product_preferred_vendors ppv ON p.id = ppv.product_id
        LEFT JOIN users v ON ppv.vendor_id = v.id
        LEFT JOIN product_procurement_types ppt ON p.id = ppt.product_id
        LEFT JOIN procurement_types proc_types ON ppt.procurement_type_id = proc_types.id
        GROUP BY
        p.id,
        p.sku,
        p.fnsku,
        p.name,
        p.mrp,
        p.cop,
        p.description,
        p.remark,
        p.barcode,
        p.myntra_style_id,
        p.myntra_sjit_style_id,
        p.asin,
        p.nykaa_style_id,
        p.nykaa_fashion_style_id,
        p.image_url,
        p.color,
        p.calculated_mrp,
        p.landing_price,
        p.cogs,
        p.unit_of_measure,
        p.material,
        p.weight,
        p.height_dimension,
        p.width_dimension,
        p.length_dimension,
        p.vendor_lead_time,
        p.moq,
        p.status,
        p.type,
        p.value,
        p.utilization,
        p.min_stock,
        p.max_stock,
        p.available_stock,
        p.daily_run_rate,
        p.asp,
        p.bin,
        c.name,
        cat.code,
        sub_cat.code,
        rm_cat.code,
        s.name,
        h.code,
        mpt.name
    ORDER BY p.id
    """
    )

    # Execute query and get results
    from core import db

    result = db.session.execute(query)

    # Stream CSV directly without pandas
    output = io.StringIO()
    writer = csv.writer(output)

    # Write headers
    headers = [
        "sku",
        "fnsku",
        "name",
        "mrp",
        "cop",
        "description",
        "remark",
        "classification",
        "category",
        "sub_category",
        "rm_category",
        "main_product_type",
        "barcode",
        "myntra_style_id",
        "myntra_sjit_style_id",
        "asin",
        "nykaa_style_id",
        "nykaa_fashion_style_id",
        "image_url",
        "tags",
        "tag_owners",
        "fabrics",
        "preferred_vendors",
        "procurement_types",
        "color",
        "size",
        "hsn",
        "calculated_mrp",
        "landing_price",
        "cogs",
        "unit_of_measure",
        "material",
        "weight",
        "height_dimension",
        "width_dimension",
        "length_dimension",
        "vendor_lead_time",
        "moq",
        "status",
        "type",
        "value",
        "utilization",
        "min_stock",
        "max_stock",
        "available_stock",
        "daily_run_rate",
        "asp",
        "bin",
    ]
    writer.writerow(headers)

    # Write data rows
    row_count = 0
    for row in result:
        writer.writerow(
            [
                row.sku or "",
                row.fnsku or "",
                row.name or "",
                row.mrp or "",
                row.cop or "",
                row.description or "",
                row.remark or "",
                row.classification or "",
                row.category or "",
                row.sub_category or "",
                row.rm_category or "",
                row.main_product_type or "",
                row.barcode or "",
                row.myntra_style_id or "",
                row.myntra_sjit_style_id or "",
                row.asin or "",
                row.nykaa_style_id or "",
                row.nykaa_fashion_style_id or "",
                safe_image_url(row.image_url) or "",
                row.tag_names or "",
                row.tag_owners or "",
                row.fabric_names or "",
                row.preferred_vendors or "",
                row.procurement_types or "",
                row.color or "",
                row.size or "",
                row.hsn or "",
                row.calculated_mrp or "",
                row.landing_price or "",
                row.cogs or "",
                row.unit_of_measure or "",
                row.material or "",
                row.weight or "",
                row.height_dimension or "",
                row.width_dimension or "",
                row.length_dimension or "",
                row.vendor_lead_time or "",
                row.moq or "",
                row.status or "",
                row.type or "",
                row.value or "",
                row.utilization or "",
                row.min_stock or "",
                row.max_stock or "",
                row.available_stock or "",
                row.daily_run_rate or "",
                row.asp or "",
                row.bin or "",
            ]
        )
        row_count += 1

    if row_count == 0:
        return APIResponse.respond({"message": "No Products in the Database"}, 204)

    csv_data = output.getvalue()
    output.close()

    return Response(
        csv_data,
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=Product-Master-Data.csv"},
    )
