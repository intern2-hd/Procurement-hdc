import { SkuPRBifurcation } from "../../models/procurement/SkuPRBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { MR } from "@/middleware/models/procurement/MR";

export class SkuPRBifurcationService {
  // Get Sku Bifurcations by MR ID
  public static getByPR(prid: number): CancelablePromise<Array<SkuPRBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/sku-pr-bifurcation/list/${prid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Sku Bifurcations in Database",
      },
    });
  }


  public static getMRBySKU(skuid: number): CancelablePromise<MR[]> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/procurement/sku-pr-bifurcation/getmr/${skuid}`,
    errors: {
      404: "MR not found",
      204: "No MR for this SKU",
      500: "Internal Server Error",
    },
  });
}


}
  
   


