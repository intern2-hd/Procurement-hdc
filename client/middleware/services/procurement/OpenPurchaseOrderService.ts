import { Opr, PurchaseOrderRemark } from "../../models/procurement/Opr";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface PoVendorDetails {
  mr_id: number; // Assuming mr_id is a number
  vendor_name: string;
  vendor_number: string;
}
export class OpenPurchaseOrderService {
  public static getAllOpenPurchaseOrders(): CancelablePromise<Array<Opr>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/opr/All",
      errors: {
        500: "Internal Server Error",
        204: "No Open Purchase Orders Found",
      },
    });
  }

  public static postBulkOpenPurchseOrders(file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/opr/bulk",
      formData: {
        file: file,
      },
      errors: {
        500: "Internal Server Error",
        400: "Unsupported File Format",
        402: "Wrong File Structure",
      },
    });
  }
  public static postRemarks(body: {
    order_number: string;
    item_name: string;
    remark: string;
  }): CancelablePromise<PurchaseOrderRemark> {
    return __request(OpenAPI, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/opr/remarks",
      errors: {
        500: "Internal Server Error",
        400: "Invalid Data Provided",
      },
    });
  }

  public static getRemarks(
    order_number: string,
    item_name: string,
  ): CancelablePromise<PurchaseOrderRemark[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/opr/remarks",
      query: { order_number, item_name },
      errors: {
        500: "Internal Server Error",
        400: "Invalid Data Provided",
      },
    });
  }

  public static getAllNewOpenPurchaseOrders(): CancelablePromise<Array<Opr>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/opr/new",
      errors: {
        500: "Internal Server Error",
        204: "No New Open Purchase Orders Found",
      },
    });
  }
  public static getOpenPurchaseOrderById(
    order_number: string,
    item_name: string,
  ): CancelablePromise<Opr> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/opr/${order_number}/${item_name}`,
      errors: {
        500: "Internal Server Error",
        204: `Open Purchase Order with ID ${order_number} and item name ${item_name} not found`,
      },
    });
  }

  public static getOpenPOsFromTally(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/opr/from_tally", // Correct URL
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  // Add this new function to your OpenPurchaseOrderService class

  public static processSyncedPOs(poData: any[]): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/opr/process_tally_data",
      body: poData,
      mediaType: "application/json",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getPurchaseOrderDetails(
    order_number: string,
  ): CancelablePromise<PoVendorDetails> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/opr/details/${order_number}`,
      errors: {
        500: "Internal Server Error",
        404: "Details not found for this order number",
      },
    });
  }

  public static getPoProcessing(order_number: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/opr/processing/${order_number}`,
      errors: {
        500: "Internal Server Error",
        404: "Details not found for this order number",
      },
    });
  }

  public static post_actionable_date(
    order_number: string,
    data: any,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/opr/actionable_dates/${order_number}`,
      body: data,
      mediaType: "application/json",
      errors: {
        500: "Internal Server Error",
        404: "Details not found for this order number",
      },
    });
  }

  public static update_actionable_date(
    order_number: string,
    data: any,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/opr/update/actionable_dates/${order_number}`,
      body: data,
      mediaType: "application/json",
      errors: {
        500: "Internal Server Error",
        404: "Details not found for this order number",
      },
    });
  }
  public static getLastUploadTime(): CancelablePromise<{
    last_upload_time: string | null;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/opr/last_upload_time`,
    });
  }

  public static exportOverduePOs(filters: {
    search_term?: string;
    filter_column?: string;
    filter_value?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/opr/export/overdue",
      query: {
        search_term: filters.search_term,
        filter_column: filters.filter_column,
        filter_value: filters.filter_value,
      },
      mediaType: "blob",
    });
  }

  // Check if any bulk upload (PO or Inventory) is currently in progress.
  // Returns { locked: boolean, type: "po" | "inventory" | null, started_at: string | null }
  public static getUploadStatus(): CancelablePromise<{
    locked: boolean;
    type: string | null;
    started_at: string | null;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/opr/bulk/status",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  // Revise PO Due Date with Tally confirmation
  public static reviseDueDate(data: {
    order_number: string;
    revised_due_date: string;
    tally_confirmation: boolean;
    remarks?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/opr/revise-due-date",
      body: data,
      errors: {
        400: "Bad Request",
        403: "Forbidden",
        404: "Not Found",
        500: "Internal Server Error",
      },
    });
  }

  // Get PO Due Date revision history
  public static getDueDateHistory(orderNumber: string): CancelablePromise<
    Array<{
      id: number;
      order_number: string;
      mr_id: number | null;
      previous_due_date: string | null;
      revised_due_date: string;
      changed_by: number;
      changed_by_name: string | null;
      changed_by_email: string | null;
      tally_confirmed: boolean;
      remarks: string | null;
      created_at: string;
    }>
  > {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/opr/due-date-history/${encodeURIComponent(orderNumber)}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
