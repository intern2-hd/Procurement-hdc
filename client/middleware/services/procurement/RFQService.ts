import { RFQ } from "../../models/procurement/RFQ";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class RFQService {
  // List all RFQs
  public static getAllRFQs(): CancelablePromise<Array<RFQ>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/rfq/all",
      errors: {
        500: "Internal Server Error",
        204: "No RFQ Found",
      },
    });
  }

  // List new RFQs
  public static getNewRFQs(): CancelablePromise<Array<RFQ>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/rfq/new",
      errors: {
        500: "Internal Server Error",
        204: "No RFQ Found",
      },
    });
  }

  // Get a RFQ
  public static getByRFQ(id: number): CancelablePromise<RFQ> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/rfq/${id}`,
      errors: {
        500: "Internal Server Error",
        204: `RFQ with ${id} is not present in Database`,
      },
    });
  }

  // Create new RFQ
  public static postCreateRFQ(body: {
    due_date: string;
    vendor_code: string;
    sku_bifurcation: {
      sku: string;
      uom: string;
      rate: number;
      qty: number;
      delivery_date: string | undefined;
      payment_terms: string;
    }[];
  }): CancelablePromise<Array<RFQ>> {
    return __request(OpenAPI, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/rfq/create",
      errors: {
        500: "INternal Server Error",
      },
    });
  }

  // Edit RFQ
  public static patchEditRFQ(body: any): CancelablePromise<RFQ> {
    return __request(OpenAPI, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/rfq/edit",
      errors: {
        500: "Internal Server Error",
        204: "RFQ does not exist",
        403: "You are not authorized to edit this RFQ",
      },
    });
  }

  // Delete RFQ
  public static deleteRFQ(rfqid: Number): CancelablePromise<{ message?: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/rfq/delete/${rfqid}`,
      errors: {
        500: "Internal Server Error",
        403: "RFQ Does not exist",
      },
    });
  }

  // Get all Vendor RFQs
  public static getAllVendorRFQs(vendorId: string): CancelablePromise<Array<RFQ>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/rfq/vendor/all/${vendorId}`,
      errors: {
        500: "Internal Server Error",
        204: "No RFQ Found",
      },
    });
  }

  // Get new Vendor RFQs
  public static getNewVendorRFQs(vendorId: string): CancelablePromise<Array<RFQ>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/rfq/vendor/new/${vendorId}`,
      errors: {
        500: "Internal Server Error",
        204: "No RFQ Found",
      },
    });
  }
}
