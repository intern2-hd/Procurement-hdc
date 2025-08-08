import { SkuRFQBifurcation } from "../../models/procurement/SkuRFQBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class SkuRFQBifurcationService {
  // Get Sku RFQ Bifurcation by RFQ ID
  public static getByRFQ(
    rfqid: number
  ): CancelablePromise<Array<SkuRFQBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/sku-rfq-bifurcation/list/${rfqid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Sku RFQ Bifurcation in the Database",
      },
    });
  }
}
