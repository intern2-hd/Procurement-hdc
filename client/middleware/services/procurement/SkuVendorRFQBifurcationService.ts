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

  // Get Sku Vendor RFQ Bifurcation using RFQ and Vendor ID
  public static getByRFQVendor(
    rfqid: number,
    vendorId: number
  ): CancelablePromise<Array<SkuVendorRFQBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/sku-vendor-rfq-bifurcation/${rfqid}/${vendorId}`,
      errors: {
        500: "Internal Server Error",
        204: "No Sku Vendor RFQ Bifurcation in Database",
      },
    });
  }

  // Edit Sku Vendor RFQ Bifurcation
  public static patch(body: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/sku-vendor-rfq-bifurcation/edit",
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
