from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required


from core.models.procurement.job_work import JobWork

from core.apis.procurement.schemas import job_works_schema, job_work_schema


jobWork_resources = Blueprint("jobWork_resources", __name__)


@jobWork_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create_job_work(user_id, user_role):
    """Create or update (upsert) a JobWork record for a given prid + skuid.

    If a JobWork record already exists for the same prid + skuid, it is updated
    in place instead of creating a duplicate. This prevents duplicate rows when
    the same SKU is linked to an existing PR more than once.
    """
    try:
        data = request.get_json() or {}
        print(f"Upsert Job Work payload: {data}")

        prid = data.get("prid")
        vendor_code = data.get("vendor_code")
        skuid = data.get("skuid")
        process_type = data.get("process_type")
        qty = data.get("qty")
        cop_in_house = data.get("cop_in_house") or 0
        cop_in_job = data.get("cop_in_job") or 0
        Vendor_rate = (
            data.get("Vendor_rate")
            if data.get("Vendor_rate") is not None
            else data.get("vendor_rate")
        )
        remarks = data.get("remarks")
        bom_data_array = data.get("bom_data") or data.get("bomData") or []

        # Upsert: update the existing record if one already exists for this prid+skuid.
        # This prevents duplicate rows when the same SKU is re-submitted against an existing PR.
        existing = None
        if prid and skuid:
            existing = JobWork.query.filter_by(prid=prid, skuid=skuid).first()

        if existing:
            existing.vendor_code = vendor_code
            existing.process_type = process_type
            existing.qty = qty
            existing.cop_in_house = cop_in_house
            existing.cop_in_job = cop_in_job
            existing.Vendor_rate = Vendor_rate
            existing.remarks = remarks
            existing.bom_data = bom_data_array
            jobwork = existing
        else:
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
            db.session.add(jobwork)

        # Recalculate & sync ExtraChargesBifurcation total amount for this PR
        if prid:
            try:
                from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
                all_jws = JobWork.query.filter_by(prid=prid).all()
                total_amount = sum(
                    (float(j.qty) if j.qty else 0.0) * (float(j.Vendor_rate) if j.Vendor_rate is not None else 0.0)
                    for j in all_jws
                )
                extra = ExtraChargesBifurcation.query.filter_by(prid=prid).first()
                if extra:
                    extra.amount = total_amount
                    extra.remarks = "Raw Material Processing Charges"
                else:
                    extra = ExtraChargesBifurcation(
                        prid=prid,
                        amount=total_amount,
                        tax=0.0,
                        remarks="Raw Material Processing Charges",
                    )
                    db.session.add(extra)
            except Exception as ex:
                print(f"Error updating extra charges in create_job_work: {ex}")

        db.session.commit()

        return APIResponse.respond(
            {
                "data": job_work_schema.dump(jobwork),
                "message": "Job Work created/updated successfully",
                "job_work_id": jobwork.id,
            },
            201,
        )

    except Exception as e:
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
            cop_in_house = job.get("cop_in_house") or 0
            cop_in_job = job.get("cop_in_job") or 0
            vendor_code = job.get("vendor_code")
            vendor_rate = (
                job.get("Vendor_rate")
                if job.get("Vendor_rate") is not None
                else job.get("vendor_rate")
            )
            remarks = job.get("remarks", "")
            bom_data = job.get("bom_data") if "bom_data" in job else job.get("bomData")

            # Fetch the existing job work record
            job_id = job.get("id")
            if job_id:
                editJobWork = JobWork.query.filter_by(id=job_id).first()
            else:
                editJobWork = JobWork.query.filter_by(
                    prid=prid, skuid=skuid, vendor_code=vendor_code
                ).first()

            if editJobWork:
                editJobWork.process_type = process_type
                editJobWork.qty = qty
                editJobWork.cop_in_house = cop_in_house
                editJobWork.cop_in_job = cop_in_job
                editJobWork.Vendor_rate = vendor_rate
                editJobWork.remarks = remarks
                if bom_data is not None:
                    editJobWork.bom_data = bom_data
                db.session.add(editJobWork)
                updated_records.append(editJobWork)

                # Sync back to JobWorkPlanItem if a linked JobWorkPlan exists
                try:
                    from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem
                    plan = JobWorkPlan.query.filter_by(pr_id=prid).first()
                    if plan:
                        plan_item = JobWorkPlanItem.query.filter_by(plan_id=plan.id, sku_id=skuid).first()
                        if plan_item:
                            plan_item.qty = qty
                            plan_item.vendor_rate = vendor_rate
                            if vendor_code:
                                plan_item.vendor_id = vendor_code
                            if process_type:
                                plan_item.process_type = process_type
                except Exception:
                    pass

        # Recalculate & sync ExtraChargesBifurcation total amount for this PR
        if prid:
            try:
                from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
                all_jws = JobWork.query.filter_by(prid=prid).all()
                total_amount = sum(
                    (float(j.qty) if j.qty else 0.0) * (float(j.Vendor_rate) if j.Vendor_rate is not None else 0.0)
                    for j in all_jws
                )
                extra = ExtraChargesBifurcation.query.filter_by(prid=prid).first()
                if extra:
                    extra.amount = total_amount
                    extra.remarks = "Raw Material Processing Charges"
                else:
                    extra = ExtraChargesBifurcation(
                        prid=prid,
                        amount=total_amount,
                        tax=0.0,
                        remarks="Raw Material Processing Charges",
                    )
                    db.session.add(extra)
            except Exception as ex:
                print(f"Error updating extra charges in update_job_work: {ex}")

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
