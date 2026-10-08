from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
from .schemas import mr_delivery_timelines_schema

mr_delivery_timeline_resources = Blueprint("mr_delivery_timeline_resources", __name__)


@mr_delivery_timeline_resources.route(
    "/list/<int:mrid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def list_by_mrid(user_id, user_role, mrid):
    """List all MR Delivery Timelines for a given MR ID."""
    try:
        timelines = MRDeliveryTimeline.get_by_mrid(mrid)
        if not timelines:
            return APIResponse.respond([], 200)
        return APIResponse.respond(
            mr_delivery_timelines_schema.dump(timelines), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
