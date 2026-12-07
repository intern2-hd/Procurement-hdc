import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { GateEntryBifurcation } from "@/middleware/models/procurement/GateEntryBifurcation";

export class GateEntryPointService {
  public static createGateEntry(
    body: GateEntryBifurcation,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/create",
      body: body,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getGateEntryPoPending(
    page: number,
    limit: number,
    search?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/list",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getGateEntryByQCPending(
    page: number,
    limit: number,
    search?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/list/qc-pending",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getGateEntryByInvoiceUpload(
    page: number,
    limit: number,
    search?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/list/po-uploaded",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getGateEntryByChallanUpload(
    page: number,
    limit: number,
    search?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/list/challan-list",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getGateEntryByGrnUpload(
    page: number,
    limit: number,
    search?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/list/pb-uploaded",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getGateEntryByClosed(
    page: number,
    limit: number,
    search?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/list/process-closed",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }
  public static getGateEntryById(
    id: number,
  ): CancelablePromise<GateEntryBifurcation> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/detail/${id}`,
      errors: {
        500: "Internal Server Error",
        204: `Gate Entry with ${id} is not present in Database`,
      },
    });
  }

  public static openPoList(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/open-po/list",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static updateGateEntry(
    id: number,
    body: GateEntryBifurcation,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/gate-entry/update-status/${id}`,
      body: body,
      errors: {
        409: "Duplicate bill number detected for this vendor",
        500: "Internal Server Error",
      },
    });
  }

  public static notifyJobWorkInward(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/${id}/notify-jobwork-inward`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static checkDuplicateBill(
    vendorName: string,
    billNo: string,
    excludeId?: number,
  ): CancelablePromise<{
    is_duplicate: boolean;
    message?: string;
    duplicate_gate_entry?: {
      id: number;
      gate_entry_no: string;
      bill_no: string;
      vendor_name: string;
      status: string;
      po_number: string;
    };
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/check-duplicate-bill`,
      query: {
        vendor_name: vendorName,
        bill_no: billNo,
        exclude_id: excludeId,
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static checkDuplicatePo(
    poNumber: string,
    excludeId?: number,
  ): CancelablePromise<{
    is_duplicate: boolean;
    message?: string;
    duplicate_count?: number;
    duplicate_gate_entry?: {
      id: number;
      gate_entry_no: string;
      bill_no: string;
      vendor_name: string;
      status: string;
      po_number: string;
    };
    all_duplicates?: Array<{
      id: number;
      gate_entry_no: string;
      bill_no: string;
      vendor_name: string;
      status: string;
      po_number: string;
    }>;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/check-duplicate-po`,
      query: {
        po_number: poNumber,
        exclude_id: excludeId,
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static updateGateEntryPo(
    id: number,
    payload: { po_number: string; vendor_name?: string },
  ): CancelablePromise<{
    message: string;
    po_number: string;
    is_duplicate_po?: boolean;
    duplicate_gate_entry?: any;
  }> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/gate-entry/update-po/${id}`,
      body: payload,
      errors: {
        400: "Bad Request",
        403: "Forbidden",
        404: "Gate Entry Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static updateGateEntryBillNo(
    id: number,
    payload: { bill_no: string },
  ): CancelablePromise<{
    message: string;
    bill_no: string;
    is_duplicate_bill?: boolean;
    duplicate_gate_entry?: any;
  }> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/gate-entry/update-bill-no/${id}`,
      body: payload,
      errors: {
        400: "Bad Request",
        403: "Forbidden",
        404: "Gate Entry Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static updateGateEntryExtra(
    id: number,
    body: any,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/gate-entry/update-extra/${id}`,
      body: body,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Updates only the remarks for a specific gate entry.
   * @param id The ID of the gate entry
   * @param remarks The new remarks string
   * @returns CancelablePromise<any>
   */
  public static updateGateEntryRemarks(
    id: number,
    remarks: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/gate-entry/update-remarks/${id}`,
      body: { remarks: remarks },
      errors: {
        400: "Remarks field is required",
        404: "Gate entry not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Updates only the owner for a specific gate entry.
   * @param id The ID of the gate entry
   * @param owner_id The new owner id
   * @returns CancelablePromise<any>
   */
  public static updateGateEntryOwner(
    id: number,
    owner_id: number | null,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/procurement/gate-entry/update-owner/${id}`,
      body: { owner: owner_id },
      errors: {
        404: "Gate entry not found",
        500: "Internal Server Error",
      },
    });
  }
  /**
   * Fetch dashboard overview data
   * Includes:
   * - summary cards
   * - parcel table
   * - SLA breach data
   * - stage timings
   */

  public static getDashboardOverview(
    startDate?: string,
    endDate?: string,
    breachedOnly?: boolean,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/admin/dashboard/overview",

      query: {
        start_date: startDate,
        end_date: endDate,
        breached_only: breachedOnly,
      },

      errors: {
        403: "Forbidden",
        500: "Internal Server Error",
      },
    });
  }
  public static getPoSkusForQc(poNumber: string, gateEntryId?: number): CancelablePromise<any> {
    const query = gateEntryId ? `?gate_entry_id=${gateEntryId}` : "";
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/qc/get-po-skus/${poNumber}${query}`,
      errors: {
        404: "PO not found",
        500: "Internal Server Error",
      },
    });
  }

  public static getInwardSkusForPo(poNumber: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/inward-skus/${poNumber}`,
      errors: {
        404: "PO / MR not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Creates a new QC Batch and starts the performance timer.
   * @param data Object containing gate_entry_id and batch_no
   */
  public static createQcBatch(data: {
    gate_entry_id: number;
    batch_no: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/qc/create-batch",
      body: data,
      errors: {
        400: "Invalid data provided",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Saves the QC results (passed/failed quantities) for a specific batch.
   * @param data Object containing batch_id and array of items
   */
  public static saveBatchItems(data: {
    batch_id: number;
    items: Array<{
      vinculum_qty: number;
      vinculum_adj_key?: string;
      sku_id: number;
      qc_qty: number;
      passed: number;
      failed: number;
      remarks: string;
    }>;
    finalize_batch?: boolean;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/qc/save-batch-items",
      body: data,
      errors: {
        404: "Batch not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Deletes a QC Batch and its associated SKU results.
   * @param batchId The primary key ID of the batch
   */
  public static deleteQcBatch(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/gate-entry/qc/delete-batch/${batchId}`,
      errors: {
        404: "Batch not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Unlocks a completed/locked QC Batch (Dev role only).
   * @param batchId The primary key ID of the batch
   */
  public static unlockQcBatch(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/unlock-batch/${batchId}`,
      errors: {
        400: "Batch is not locked",
        403: "Unauthorized",
        404: "Batch not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Resends the 'Approve QC Batch' email for a completed, unapproved QC Batch.
   * @param batchId The primary key ID of the batch
   */
  public static resendQcBatchApproval(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/resend-approval/${batchId}`,
      errors: {
        400: "Batch is not completed or already approved",
        404: "Batch not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Bulk resends pending QC batch & GRN receipt approval emails for explicit gate entry IDs.
   */
  public static bulkResendApprovalEmails(data: {
    gate_entry_ids: number[];
    location?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/qc/bulk-resend-approval",
      body: data,
      errors: {
        400: "Bad Request",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * One-shot Dev action to approve explicit pending QC/GRN entries and move them to PB or Invoice Pending.
   */
  public static bulkClearPendingApprovals(data: {
    gate_entry_ids: number[];
    location?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/qc/bulk-clear-pending-approvals",
      body: data,
      errors: {
        400: "Bad Request",
        403: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Lists all existing QC batches for a specific Gate Entry.
   * @param gateEntryId The ID of the Gate Entry
   */
  public static listEntryBatches(gateEntryId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/qc/list-batches/${gateEntryId}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static QcFinialedBatches(
    gateEntryId: number,
    body?: any,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST", // 🚀 CHANGE THIS FROM "GET" TO "POST"
      url: `/procurement/gate-entry/qc/finalize-gate-entry/${gateEntryId}`,
      body: body,
      errors: {
        400: "Incomplete Batches",
        404: "Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static uploadQcReviewImages(formData: FormData): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/qc/upload-review-images",
      body: formData,

      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getQcReviews(
    page: number,
    limit: number,
    search?: string,
    status?: string,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/qc/review/list",
      query: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(status ? { status } : {}),
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getQcReviewDetail(gateEntryId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/qc/review/detail/${gateEntryId}`,
      errors: {
        404: "Review not found",
        500: "Internal Server Error",
      },
    });
  }

  public static approveQcReview(
    gateEntryId: number,
    body: { review_note?: string },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/review/approve/${gateEntryId}`,
      body: body,
      errors: {
        404: "Review not found",
        500: "Internal Server Error",
      },
    });
  }

  public static rejectQcReview(
    gateEntryId: number,
    body: { review_note?: string },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/review/reject/${gateEntryId}`,
      body: body,
      errors: {
        404: "Review not found",
        500: "Internal Server Error",
      },
    });
  }

  public static getPoDeliveriesForInward(
    poNumber: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/monitoring/po-deliveries`,
      query: {
        po_number: poNumber,
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
