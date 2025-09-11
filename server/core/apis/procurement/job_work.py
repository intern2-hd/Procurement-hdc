from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json


from core.models.procurement.job_work import JobWork
from core.models.product.bombing import ProductBombing

from core.apis.procurement.schemas import  job_works_schema,job_work_schema



jobWork_resources = Blueprint("jobWork_resources", __name__)


@jobWork_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
def create_job_work(user_id, user_role):
    try:
        data = request.get_json()
        print(data)

        prid = data.get("prid")
        vendor_code = data.get("vendor_code")
        skuid = data.get("skuid")
        qty = data.get("qty")
        cop_in_house = data.get("cop_in_house")
        cop_in_job = data.get("cop_in_job")
        # Corrected key from 'Vendor_rate' to 'vendor_rate'
        Vendor_rate = data.get("Vendor_rate")
        remarks = data.get("remarks")
        bom_data_array = data.get("bomData", [])

        
        # Create a new JobWork instance
        jobwork = JobWork(
            prid=prid,
            vendor_code=vendor_code,
            skuid=skuid,
            qty=qty,
            cop_in_house=cop_in_house,
            cop_in_job=cop_in_job,
            Vendor_rate=Vendor_rate,
            remarks=remarks,
            bom_data=bom_data_array,
        )

        # Add the new instance to the session and commit
        db.session.add(jobwork)
        db.session.flush()

        # Loop through the bomData and check for existing SKUs before creating
        for bom_item in bom_data_array:
            sku_to_check = skuid

            # Check if a ProductBombing record with the same SKU already exists
            existing_bom = db.session.query(ProductBombing).filter_by(product_id=sku_to_check).first()
            
            # If a BOM entry for this SKU is found, skip creating a new one
            if existing_bom:
                print(f"BOM entry for SKU {sku_to_check} already exists. Skipping creation.")
                continue

            # Create a new ProductBombing entry if it doesn't exist
            product_bombing = ProductBombing(
                
                product_id=sku_to_check,
                sku=bom_item.get("sku"),
                quantity=bom_item.get("quantity"),
                unit_of_measure=bom_item.get("unit_of_measure"),
                image_url=bom_item.get("image_url") or "",
                
            )
            db.session.add(product_bombing)

        # Commit all changes to the database in a single transaction
        db.session.commit()

        return APIResponse.respond({
            "data": job_work_schema.dump(jobwork),
            "message": "Job Work and associated BOM data created successfully",
            "job_work_id": jobwork.id
        }, 201)


    except Exception as e:
        # Return a proper error response to prevent the TypeError
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)

