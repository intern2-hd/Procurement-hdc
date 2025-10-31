from flask import Blueprint
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.models.product.product import ProcurementType
from core.apis.product.schemas import ProcurementTypeSchema
from core.libs.exceptions import HDCoError

procurement_type_resources = Blueprint("procurement_type_resources", __name__)


@procurement_type_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
def get_all_procurement_types(user_id, user_role):
    """List all procurement types."""
    try:
        types = ProcurementType.query.all()
        if not types:
            return APIResponse.respond(
                {"message": "No procurement types found in the database"}, 204
            )

        schema = ProcurementTypeSchema(many=True)
        return APIResponse.respond(schema.dump(types), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
