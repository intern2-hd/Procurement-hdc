from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_bifurcation import SkuBifurcation
from sqlalchemy import update, text
from .schemas import sku_bifurcation_schema, sku_bifurcations_schema

sku_bifurcation_resources = Blueprint("sku_bifurcation_resources", __name__)


@sku_bifurcation_resources.route(
    "/list/<int:mrid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def list_by_mrid(user_id, user_role, mrid):
    """List all SKU Bifurcations using MR Id, including PRID + RFQID."""
    try:
        rows = (
            db.session.execute(
                text(
                    """
                    SELECT
                        sb.id,
                        sb.mrid,
                        sb.skuid,
                        sb.rate,
                        sb.qty,
                        sb.tax,
                        sb.comparative_statement,
                        COALESCE(sb.remarks, MAX(spb.remarks)) as remarks,
                        MAX(spb.prid) as prid,
                        MAX(spb.rfqid) as rfqid
                    FROM sku_bifurcation sb
                    LEFT JOIN sku_pr_bifurcation spb
                        ON sb.skuid = spb.skuid
                        AND sb.mrid = spb.mrid
                    WHERE sb.mrid = :mrid
                    GROUP BY
                        sb.id,
                        sb.mrid,
                        sb.skuid,
                        sb.rate,
                        sb.qty,
                        sb.tax,
                        sb.comparative_statement,
                        sb.remarks
                    """
                ),
                {"mrid": mrid},
            )
            .mappings()
            .all()
        )

        return APIResponse.respond([dict(r) for r in rows], 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
