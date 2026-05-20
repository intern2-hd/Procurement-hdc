import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PaymentStatus =
  | "Pending"
  | "Reviewed"
  | "Approved"
  | "Tally Updated"
  | "Under Process"
  | "Closed";

export type PaymentType = "Advance" | "PurchaseBooking" | "Imprest";

export interface PaymentStatusItem {
  id: number;
  date: string;
  ref_no: string | null;
  po_number: string | null;
  party_name: string;
  nature_of_expense: string;
  payment_type: PaymentType;
  amount: number;
  due_date: string;
  status: PaymentStatus;
  due_by_days: number | null;
  payment_done_date: string | null;
  jb_number: string | null;
  tally_no: string | null;
  remarks: string | null;
  activity_log: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  under_process_at: string | null;
  closed_at: string | null;
  created_at: string;
}

export interface PaymentStatusSummary {
  new: PaymentStatusItem[];
  reviewed: PaymentStatusItem[];
  approved: PaymentStatusItem[];
  under_process: PaymentStatusItem[];
  closed: PaymentStatusItem[];
}

export interface LastPaymentUploadTime {
  last_upload_time: string | null;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class PaymentStatusService {
  /** Fetch all payment buckets */
  public static getPaymentsSummary(): CancelablePromise<PaymentStatusSummary> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/payments/due_and_paid",
      errors: { 500: "Internal Server Error" },
    });
  }

  /** Bulk status update (Pending→Reviewed, Reviewed→Approved, etc.) */
  public static bulkUpdateStatus(
    ids: number[],
    new_status: string,
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/procurement/payments/bulk-status",
      body: { ids, new_status },
      errors: { 400: "Bad Request", 404: "Not Found" },
    });
  }

  /** Bulk set JB Number on Imprest payments → Closed */
  public static bulkSetJbNumber(
    ids: number[],
    jb_number: string,
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/procurement/payments/bulk-jb",
      body: { ids, jb_number },
      errors: { 400: "Bad Request", 404: "Not Found" },
    });
  }

  /** Bulk set Tally No on Advance payments → Tally Updated */
  public static bulkSetTallyNumber(
    ids: number[],
    tally_no: string,
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/procurement/payments/bulk-tally",
      body: { ids, tally_no },
      errors: { 400: "Bad Request", 404: "Not Found" },
    });
  }

  /** Bulk set Payment Done Date on Under Process payments → Closed */
  public static bulkSetPaymentDoneDate(
    ids: number[],
    payment_done_date: string,
    resolution_map: Record<number, number> = {},
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/procurement/payments/bulk-payment-done",
      body: { ids, payment_done_date, resolution_map },
      errors: { 400: "Bad Request", 404: "Not Found" },
    });
  }

  /** Download approved payments as Excel + mark Under Process */
  public static downloadPayments(): string {
    return `${OpenAPI.BASE}/procurement/payments/download`;
  }

  /** Upload PurchaseBooking sheet */
  public static uploadPayments(file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/payments/upload",
      body: formData,
      errors: { 400: "Bad Request", 422: "Unprocessable Entity" },
    });
  }

  /** Confirm upload */
  public static uploadConfirmPayments(payload: {
    new_entries: any[];
    updates: any[];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/payments/upload-confirm",
      body: payload,
      errors: { 400: "Bad Request", 500: "Internal Server Error" },
    });
  }

  /** Last upload time */
  public static getLastUploadTime(): CancelablePromise<LastPaymentUploadTime> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/payments/last_upload_time",
      errors: { 500: "Internal Server Error" },
    });
  }

  /** Update remarks for a single payment */
  public static updateRemarks(
    id: number,
    remarks: string,
  ): CancelablePromise<{
    message: string;
    id: number;
    remarks: string | null;
    activity_log: string | null;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/procurement/payments/update-remarks",
      body: { id, remarks },
      errors: { 400: "Bad Request", 404: "Not Found" },
    });
  }
}
