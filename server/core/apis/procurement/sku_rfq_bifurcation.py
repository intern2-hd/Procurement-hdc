from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_rfq_bifurcation import SkuRFQBifurcation
from sqlalchemy import update, text
from .schemas import sku_rfq_bifurcation_schema, sku_rfq_bifurcations_schema

sku_rfq_bifurcation_resources = Blueprint("sku_rfq_bifurcation_resources", __name__)


@sku_rfq_bifurcation_resources.route(
    "/list/<int:rfqid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 6, 7])
def list_by_rfqid(user_id, user_role, rfqid):
    """List all SKU RFQ Bifurcations using RFQ Id."""
    try:
        rows = (
            db.session.execute(
                text(
                    """
                SELECT
                    srb.id,
                    srb.rfqid,
                    srb.skuid,
                    srb.rate_suggested,
                    srb.qty_suggested,
                    srb.delivery_date_suggested,
                    srb.payment_terms_suggested,
                    MAX(spb.prid) as prid
                FROM sku_rfq_bifurcation srb
                LEFT JOIN sku_pr_bifurcation spb
                    ON srb.rfqid = spb.rfqid
                    AND srb.skuid = spb.skuid
                WHERE srb.rfqid = :rfqid
                GROUP BY
                    srb.id,
                    srb.rfqid,
                    srb.skuid,
                    srb.rate_suggested,
                    srb.qty_suggested,
                    srb.delivery_date_suggested,
                    srb.payment_terms_suggested
            """
                ),
                {"rfqid": rfqid},
            )
            .mappings()
            .all()
        )

        # Return plain dict rows so frontend receives prid directly
        return APIResponse.respond([dict(r) for r in rows], 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
