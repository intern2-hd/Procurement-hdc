from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json


from core.models.procurement.job_work import JobWork
from core.models.product.bombing import ProductBombing

from core.apis.procurement.schemas import job_works_schema, job_work_schema


jobWork_resources = Blueprint("jobWork_resources", __name__)


@jobWork_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create_job_work(user_id, user_role):
    try:
        data = request.get_json()
        print(data)

        prid = data.get("prid")
        vendor_code = data.get("vendor_code")
        skuid = data.get("skuid")
        process_type = data.get("process_type")
        qty = data.get("qty")
        cop_in_house = data.get("cop_in_house")
        cop_in_job = data.get("cop_in_job")
        # Corrected key from 'Vendor_rate' to 'vendor_rate'
        Vendor_rate = data.get("Vendor_rate")
        remarks = data.get("remarks")
        bom_data_array = data.get("bom_data", [])

        # Create a new JobWork instance
        jobwork = JobWork(
            prid=prid,
            vendor_code=vendor_code,
            skuid=skuid,
            process_type=process_type,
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
            existing_bom = (
                db.session.query(ProductBombing)
                .filter_by(product_id=sku_to_check)
                .first()
            )

            # If a BOM entry for this SKU is found, skip creating a new one
            if existing_bom:
                print(
                    f"BOM entry for SKU {sku_to_check} already exists. Skipping creation."
                )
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

        return APIResponse.respond(
            {
                "data": job_work_schema.dump(jobwork),
                "message": "Job Work and associated BOM data created successfully",
                "job_work_id": jobwork.id,
            },
            201,
        )

    except Exception as e:
        # Return a proper error response to prevent the TypeError
        db.session.rollback()
        return HDCoError.server_error(error=e, rollback_db=False)


@jobWork_resources.route("/prid/<int:prid>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_job_work(user_id, user_role, prid):
    try:
        jobWork = JobWork.get_by_prid(prid)
        if not jobWork:
            return APIResponse.respond(
                {"data": [], "message": "No Job Work found for the given PR ID"}, 404
            )
        print(jobWork)
        return APIResponse.respond(
            {
                "data": job_works_schema.dump(jobWork),
                "message": "Job Work fetched successfully",
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)


@jobWork_resources.route("edit/<int:prid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def update_job_work(user_id, user_role, prid):
    try:
        if not prid:
            return HDCoError.bad_request(message="PR ID is required")

        data = request.get_json()
        if not data or "other_job_work" not in data:
            return HDCoError.bad_request(message="other_job_work data is required")

        other_job_work_list = data["other_job_work"]

        # Check if the received data is a list as expected
        if not isinstance(other_job_work_list, list):
            return HDCoError.bad_request(
                message="Expected 'other_job_work' to be a list of job work items."
            )

        updated_records = []

        for job in other_job_work_list:
            # Check if each item in the list is a dictionary
            if not isinstance(job, dict):
                raise TypeError("Each job item in the list must be a dictionary.")

            skuid = job.get("skuid")
            process_type = job.get("process_type")
            qty = job.get("qty")
            cop_in_house = job.get("cop_in_house")
            cop_in_job = job.get("cop_in_job")
            vendor_code = job.get("vendor_code")
            vendor_rate = job.get("vendor_rate")
            remarks = job.get("remarks", "")

            # Fetch the existing job work record
            editJobWork = JobWork.query.filter_by(
                prid=prid, skuid=skuid, vendor_code=vendor_code
            ).first()

            if editJobWork:
                editJobWork.process_type = process_type
                editJobWork.qty = qty
                editJobWork.cop_in_house = cop_in_house
                editJobWork.cop_in_job = cop_in_job
                editJobWork.vendor_rate = vendor_rate
                editJobWork.remarks = remarks
                db.session.add(editJobWork)
                updated_records.append(editJobWork)

        db.session.commit()

        # Return the list of all updated records
        return APIResponse.respond(
            {
                "data": job_works_schema.dump(updated_records, many=True),
                "message": "Job Work edited successfully",
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        # More specific error handling
        if isinstance(e, TypeError):
            return HDCoError.bad_request(message=str(e))
        return HDCoError.server_error(error=e, rollback_db=False)


@jobWork_resources.route("/delete/<int:prid>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def delete_job_work(user_id, user_role, prid):
    try:
        jobwork = JobWork.get_by_prid(prid)
        if not jobwork:
            return APIResponse.respond(
                {"data": [], "message": "No Job Work found for the given PR ID"}, 404
            )

        for bom in jobwork:
            db.session.delete(bom)
        db.session.delete(jobwork)
        db.session.commit()
        return APIResponse.respond(
            {
                "data": job_works_schema.dump(jobwork),
                "message": "Job Work deleted successfully",
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(error=e, rollback_db=False)
