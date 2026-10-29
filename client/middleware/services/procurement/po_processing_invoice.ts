import { ProcurementPoProcessingInvoice } from "@/middleware/models/procurement/po_processing_invoice_service";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request, request_auth } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

export class ProcurementPoProcessingInvoiceService {
  public static uploadPoProcessingInvoice(
    order_number: string,
    file: File,
    isChallan: boolean,
    gateEntryId: number,
    extraCharges?: number | null,
    extraChargesRemarks?: string | null
  ): CancelablePromise<ProcurementPoProcessingInvoice> {
    const formData: any = {
      files: file,
      is_challan: isChallan ? "true" : "false",
      gateEntryId: gateEntryId,
    };
    if (extraCharges !== undefined && extraCharges !== null) {
      formData.extra_charges = String(extraCharges);
    }
    if (extraChargesRemarks) {
      formData.extra_charges_remarks = extraChargesRemarks;
    }

    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/po_processing_invoice/upload/${order_number}`,
      formData: formData,
      errors: {
        500: "Internal Server Error",
        404: "Details not found for this order number",
        400: "Bad Request",
      },
    });
  }

  public static getPoInvoice(order_number: string): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/procurement/po_processing_invoice/get/${order_number}`,
    errors: {
      404: "Invoice not found",
    },
  });
}

public static updatePoInvoice(invoice_id: number, payload: any): CancelablePromise<any> {

  const token = localStorage.getItem('jwt_token');
    console.log("Token found in localStorage:", !!token);
  return request_auth(OpenAPI, {
    method: "PUT",
    url: `/procurement/po_processing_invoice/update/${invoice_id}`,
    body: payload,
    mediaType: "application/json",
    errors: {
      404: "Invoice not found",
    },
  });
}

public static deletePoInvoice(invoice_id: number): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "DELETE",
    url: `/procurement/po_processing_invoice/delete/${invoice_id}`,
    errors: {
      404: "Invoice not found",
    },
  });
}

public static apporvedPoInvoice(order_number?: number | string): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/procurement/po_processing_invoice/approved/${order_number}`,
    errors: {
      404: "Invoice not found",
    },
  });


}


}
