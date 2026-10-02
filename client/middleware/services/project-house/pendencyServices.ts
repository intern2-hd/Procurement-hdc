import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

// 1. Define the data structure to match our NEW model
export type OrderSku = {
  extern_order_no: string;
  sku: string;
  total_qty?: number | null; // 🔹 Changed
  open_qty?: number | null; // 🔹 Added
  allocated_qty?: number | null;
  pending_qty?: number | null;
  priority_flag?: boolean | null;
  order_date?: string | null;
  order_status?: string | null; // (e.g., 'Part Allocated')
  line_status?: string | null; // 🔹 Added (e.g., 'Confirmed', 'Allocated')
  customer_name?: string | null;
  phone_number?: string | null;
  ship_by_date?: string | null;
  app_status: string; // 🔹 Renamed from master_status
  updated_at?: string | null;
  order_type?: string | null;
  order_amount?: number | null;
  ship_city?: string | null;
  remarks?: string | null;
  remarks_updated_at?: string | null;
  actionable_date?: string | null;
  image_url?: string | null;
  product_name?: string | null;
  transporter?: string | null; // 🔹 Added
};

export type SkuSummary = {
  sku: string;
  available_qty: number;

  days_gt_45: number;
  days_21_45: number;
  days_11_20: number;
  days_5_10: number;
  days_lt_5: number;

  grand_total: number;
  name?: string | null;
  image_url?: string | null;
  procurement_types?: string | null;

  total_pendency_ticket_qty: number;
  total_pendency_completed_qty: number;
  total_inventory_ticket_qty: number;
  total_inventory_completed_qty: number;
};

export type SkuTicketDetail = {
  ticket_id: number;
  project_name: string;
  status: string; // e.g., 'Raised', 'In-Progress'
  created_at: string | null;
  start_date: string | null;
  deadline_date: string | null;
  required_qty: number;
  completed_qty: number;
  owner_name: string;
  ticket_type: string;
};
export type SkuTicketResponse = {
  pendency: SkuTicketDetail[];
  inventory: SkuTicketDetail[];
};

// 2. Define the payload for updating the status (simplified)
export type UpdateStatusPayload = {
  items: Array<{
    extern_order_no: string;
    sku: string; // 🔹 Key is now only 2 parts
  }>;
  new_status: "Pending" | "Closed"; // 🔹 Simplified status
};

export type UpdatePriorityPayload = {
  items: Array<{
    extern_order_no: string;
    sku: string;
  }>;
  priority_flag: boolean;
  actionable_date?: string;
  transporter?: string;
};
export type UpdateRemarksPayload = {
  items: Array<{
    extern_order_no: string;
    sku: string;
  }>;
  // The new remark text, or null to clear it
  remarks: string | null;
  actionable_date?: string;
};

// 3. Create the Service class
export class OrderSkuService {
  /**
   * @returns OrderSku An array of all order SKU items
   * @throws ApiError
   */
  public static getAllOrderSkus(): CancelablePromise<Array<OrderSku>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/orders/all",
      errors: {
        400: "Bad Request",
        500: "Internal Server Error",
      },
    });
  }

  public static getClosedOrders(
    page: number = 1,
    limit: number = 20,
    search: string = "",
  ): CancelablePromise<{
    items: Array<OrderSku>;
    total_orders: number;
    pages: number;
    current_page: number;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/orders/closed",
      query: {
        page: page,
        limit: limit,
        search: search,
      },
      errors: {
        400: "Bad Request",
        500: "Internal Server Error",
      },
    });
  }

  public static getSkuTickets(sku: string): CancelablePromise<SkuTicketResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/orders/tickets/${sku}`, // Matches the new backend route
    });
  }

  /**
   * @param file The file to upload
   * @param fromDate The start date of the report (YYYY-MM-DD)
   * @param toDate The end date of the report (YYYY-MM-DD)
   * @returns any Success message
   * @throws ApiError
   */
  public static postBulkOrderSkus(
    file: File,
    fromDate: string,
    toDate: string,
  ): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("from_date", fromDate);
    formData.append("to_date", toDate);

    return __request(OpenAPI, {
      method: "POST",
      url: "/project/orders/bulk",
      body: formData,
      // 🔹 REMOVED mediaType. Let the browser set it automatically.
      errors: {
        400: "Unsupported File Format or Bad Request (Missing Dates?)",
        422: "Wrong File Structure / Missing Columns",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * @param requestBody The items to update and the new status
   * @returns any Success message
   * @throws ApiError
   */
  public static updateStatus(
    // 🔹 Renamed
    requestBody: UpdateStatusPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/project/orders/update_status", // 🔹 Renamed API route
      body: requestBody,
      mediaType: "application/json",
    });
  }

  /**
   * @returns any The last upload time
   * @throws ApiError
   */
  public static getLastUploadTime(): CancelablePromise<{
    last_upload_time: string | null;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/orders/last_upload_time",
    });
  }

  public static updatePriority(
    requestBody: UpdatePriorityPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/project/orders/update_priority",
      body: requestBody,
      mediaType: "application/json",
    });
  }
  /**
   * @param file The stock file to upload (.csv or .xlsx)
   * @returns any Success message
   * @throws ApiError
   */
  public static postStockUpload(file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);

    return __request(OpenAPI, {
      method: "POST",
      url: "/project/orders/upload_stock", // ✅ matches backend route
      body: formData,
      errors: {
        400: "File not uploaded or bad format",
        422: "Missing required columns (SKU, Available Qty)",
        500: "Internal Server Error during stock upload",
      },
    });
  }

  /**
   * @returns any The last stock upload time
   * @throws ApiError
   */
  public static getLastStockUploadTime(): CancelablePromise<{
    last_stock_upload_time: string | null;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/orders/last_stock_upload_time", // ✅ backend route
    });
  }

  public static getSkuSummary(): CancelablePromise<Array<SkuSummary>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/orders/summary", // Matches your new backend route
    });
  }

  public static syncVinculumStock(): CancelablePromise<{
    message: string;
    updated: number;
    skipped: number;
    reset: number;
    total_uploaded: number;
  }> {
    return __request(OpenAPI, {
      method: "POST", // Matches the backend method
      url: "/project/orders/sync_vinculum_stock", // Matches the new backend route
      // The request body is empty for this call (since filters are set on the backend)
      // We don't need body, mediaType, or formData.
      errors: {
        500: "Internal Server Error during Vinculum sync or database update",
      },
    });
  }

  public static syncTallyData(): CancelablePromise<{
    message: string;
    timestamp: string;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/api/tally/sync",
      errors: {
        500: "Internal Server Error during Tally sync",
      },
    });
  }

  public static getLastTallySyncTime(): CancelablePromise<{
    last_sync_time: string | null;
    tally_connector_sync_time: string | null;
    tally_connector_sync_status: string | null;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/tally/last_sync_time",
    });
  }

  public static uploadPlaceholder(
    requestBody: Array<{
      extern_order_no: string;
      order_date: string;
      skus: Array<{ sku: string; order_qty: number }>;
    }>,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/orders/upload_placeholder",
      body: { orders: requestBody },
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * @param requestBody The items to update and the new remark text
   * @returns any Success message
   * @throws ApiError
   */
  public static updateRemarks(
    requestBody: UpdateRemarksPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      // This is the new API route we will create next
      url: "/project/orders/update_remarks",
      body: requestBody,
      mediaType: "application/json",
    });
  }
  /**
   * @returns OrderSku An array of actionable order SKU items
   * @throws ApiError
   */
  public static getActionableOrders(): CancelablePromise<Array<OrderSku>> {
    return __request(OpenAPI, {
      method: "GET", // This matches the new endpoint we created in the backend
      url: "/project/orders/actions",
    });
  }
}
