import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

// --- Type Definition (Matches your Marshmallow Schema and DB Model) ---
export interface PaymentStatusItem {
  id: number;
  date: string; // YYYY-MM-DD
  ref_no: string | null;
  po_number: string | null;
  party_name: string;
  nature_of_expense: string;
  payment_type: "Advance" | "PurchaseBooking";
  amount: number;
  due_date: string; // YYYY-MM-DD
  status: "Pending" | "Paid"; // Simplified status based on our final logic
  due_by_days: number | null;
  approval: boolean;
  utr: string | null;
}

// --- New Response Structure Type (Matches API response) ---
export interface PaymentStatusSummary {
  new: PaymentStatusItem[];
  overdue: PaymentStatusItem[];
  closed: PaymentStatusItem[];
}

export interface LastPaymentUploadTime {
  last_upload_time: string | null; // ISO string or null
}
// ----------------------------------------------------------------------

/**
 * Service to interact with the new payment status data (from the 'payments' table).
 */
export class PaymentStatusService {
  /**
   * Fetches categorized payments for the 'New', 'Overdue', and 'Closed' tabs
   * from the dedicated management endpoint.
   * @returns Object containing three arrays: new, overdue, and closed payments.
   */
  public static getPaymentsSummary(): CancelablePromise<PaymentStatusSummary> {
    return __request(OpenAPI, {
      method: "GET",
      // --- UPDATED URL to the final API endpoint ---
      url: "/procurement/payments/due_and_paid",
      errors: {
        500: "Internal Server Error",
        204: "No Payment Status records found",
      },
    });
  }
  public static toggleApproval(
    paymentId: number,
    approvalStatus: boolean,
  ): CancelablePromise<PaymentStatusItem> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/payments/${paymentId}/approval`,
      body: { approval: approvalStatus },
      errors: {
        400: "Bad Request: Approval status must be a boolean.",
        404: "Not Found: Payment record not found.",
        500: "Internal Server Error",
      },
    });
  }

  // --- 3. PUT: Record UTR and Close Payment (New) ---

  /**
   * Records the UTR number and sets the payment status to 'Paid' (Closed).
   * @param paymentId The ID of the payment to update.
   * @param utrNumber The UTR/Transaction number.
   * @returns The updated PaymentStatusItem.
   */
  public static recordUtrAndClose(
    paymentId: number,
    utrNumber: string,
  ): CancelablePromise<PaymentStatusItem> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/payments/${paymentId}/utr`,
      body: { utr: utrNumber },
      errors: {
        400: "Bad Request: Approval is required.",
        404: "Not Found: Payment record not found.",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Uploads a file containing payment data for bulk processing.
   * @param file The .csv or .xlsx file to upload.
   * @returns A summary of the upload process.
   * @throws ApiError
   */
  public static uploadPayments(file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);

    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/payments/upload", // This will be our new backend endpoint
      body: formData,
      errors: {
        400: "Bad Request: File not uploaded or incorrect format.",
        422: "Unprocessable Entity: Missing required columns in the file.",
        500: "Internal Server Error during upload process.",
      },
    });
  }
  public static getLastUploadTime(): CancelablePromise<LastPaymentUploadTime> {
    return __request(OpenAPI, {
      method: "GET",
      // Matches the new backend API route
      url: "/procurement/payments/last_upload_time",
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
