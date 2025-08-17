import { SkuVendorRFQBifurcation } from "../../models/procurement/SkuVendorRFQBifurcation.ts";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class SkuVendorRFQBifurcationService {
  // Get Sku Vendor RFQ Bifurcation using RFQ ID
  public static getByRFQ(
    rfqid: number
  ): CancelablePromise<Array<SkuVendorRFQBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/sku-vendor-rfq-bifurcation/list/${rfqid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Sku Vendor RFQ Bifurcation in the Database",
      },
    });
  }
}
