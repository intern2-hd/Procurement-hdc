import { SkuBifurcation } from "../../models/procurement/SkuBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class SkuBifurcationService {
  // Get Sku Bifurcations by MR ID
  public static getByMR(mrid: number): CancelablePromise<Array<SkuBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/sku-bifurcation/list/${mrid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Sku Bifurcations in Database",
      },
    });
  }
}
