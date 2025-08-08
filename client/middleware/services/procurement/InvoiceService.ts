import { Invoice } from "@/middleware/models/procurement/Invoice";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class InvoiceService {
  /**
   * List all invoices for a given MR ID
   */
  public static getAllInvoices(mrId: number): CancelablePromise<Array<Invoice>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/invoice/${mrId}/invoices`,
      errors: {
        500: "Internal Server Error",
        204: "No Invoice in Database",
      },
    });
  }

  /**
   * Get a single invoice by invoice ID for a given MR ID
   */
  public static getInvoice(
    mrId: number,
    invoiceId: number,
  ): CancelablePromise<Invoice> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/invoice/${mrId}/invoices/${invoiceId}`,
      errors: {
        500: "Internal Server Error",
        204: `Invoice with ID ${invoiceId} not found in Database`,
      },
    });
  }

  /**
   * Upload invoice files (multipart/form-data)
   */
  public static uploadInvoices(
    mrId: number,
    formData: FormData,
  ): CancelablePromise<{
    uploaded_files: Array<{
      drive_file_id: string;
      invoice_id: number;
      name: string;
    }>;
    failed_uploads?: string[];
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/invoice/${mrId}/upload`,
      body: formData,
      // ❌ REMOVE mediaType - let the browser set it automatically
      // mediaType: "multipart/form-data", <-- REMOVE THIS
      errors: {
        400: "Missing required form fields or no valid files",
        500: "Upload failed for all files",
      },
    });
  }
  // /**
  //  * Get the preview of an invoice file (PDF/image) from Google Drive
  //  */
  // public static getInvoicePreview(
  //   poId: number,
  //   invoiceId: number,
  // ): CancelablePromise<Blob> {
  //   return __request(OpenAPI, {
  //     method: "GET",
  //     url: `/procurement/invoice/purchase-order/${poId}/invoices/${invoiceId}/preview`,
  //     responseType: "blob", // Important: to receive a file (PDF/image)
  //     errors: {
  //       400: "Google Drive file ID is missing",
  //       404: "Invoice not found",
  //       500: "Failed to download invoice file or internal server error",
  //     },
  //   });
  // }
  /**
   * Edit invoice status by MR ID and Invoice ID
   */
  public static patchInvoiceStatus(
    mrId: number,
    invoiceId: number,
    status: string,
  ): CancelablePromise<{
    message: string;
    invoice_id: number;
    new_status: string;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/invoice/purchase-order/${mrId}/invoices/${invoiceId}/edit`,
      body: { status },
      mediaType: "application/json",
      errors: {
        400: "Missing or invalid status in request body",
        404: "Invoice not found",
        500: "Internal server error",
      },
    });
  }
}
