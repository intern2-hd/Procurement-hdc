from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.models.product.classification import Classification
from core.libs.jwt import check_jwt
from .schemas import product_classifications_schema

product_classification_resources = Blueprint(
    "product_classification_resources", __name__
)


@product_classification_resources.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
def list_classification(user_id, user_role):
    """List all classifications."""
    try:
        classification = Classification.get_all()
        if not classification:
            return APIResponse.respond(
                {"message": "no classification in database"}, 204
            )
        return APIResponse.respond(
            product_classifications_schema.dump(classification), 200
        )
    except Exception as e:
        HDCoError.server_error(rollback_db=False, error=e)
