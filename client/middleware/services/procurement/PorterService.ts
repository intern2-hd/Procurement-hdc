import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface PorterReceiptItem {
  id: number;
  porter_id: number;
  url: string;
  URL?: string;
  sas_url?: string;
  created_at?: string;
}

export interface PorterExpense {
  id: number;
  title: string;
  exp_date: string;
  amount: number;
  comment?: string | null;
  status: "New" | "Approved" | "Closed" | string;
  parent_id?: number | null;
  added_by?: number | null;
  added_by_name?: string | null;
  approved_by?: number | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  closed_by?: number | null;
  closed_by_name?: string | null;
  closed_at?: string | null;
  created_at?: string;
  updated_at?: string;
  receipts: PorterReceiptItem[];
}

export class PorterService {
  /**
   * List all Porter expenses with their receipt SAS URLs from Azure Blob Storage
   */
  public static getAllExpenses(): CancelablePromise<Array<PorterExpense>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/porter/all",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get single Porter expense by ID
   */
  public static getExpenseById(id: number): CancelablePromise<PorterExpense> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/porter/${id}`,
      errors: {
        404: "Porter expense not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Create a new Porter expense and upload attached receipt file(s) to Azure Blob Storage
   */
  public static createExpense(formData: FormData): CancelablePromise<{
    message: string;
    data: PorterExpense;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/porter/create",
      body: formData,
      errors: {
        400: "Missing required fields or invalid data",
        500: "Failed to create expense or upload to Azure Blob Storage",
      },
    });
  }

  /**
   * Update expense status (e.g. 'New' -> 'Approved' -> 'Closed')
   */
  public static updateStatus(
    id: number,
    status: string
  ): CancelablePromise<{
    message: string;
    data: PorterExpense;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/porter/${id}/status`,
      body: { status },
      errors: {
        400: "Missing status",
        404: "Porter expense not found",
        500: "Failed to update status",
      },
    });
  }

  /**
   * Bulk update status for multiple expenses or all expenses matching status
   */
  public static bulkUpdateStatus(
    ids: number[],
    status: string
  ): CancelablePromise<{
    message: string;
    count: number;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/procurement/porter/bulk-status",
      body: { ids, status },
      errors: {
        400: "Missing status",
        500: "Failed to bulk update status",
      },
    });
  }

  /**
   * Edit Porter expense details and optionally add receipts
   */
  public static editExpense(
    id: number,
    formData: FormData
  ): CancelablePromise<{
    message: string;
    data: PorterExpense;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/porter/${id}/edit`,
      body: formData,
      errors: {
        404: "Porter expense not found",
        500: "Failed to edit expense",
      },
    });
  }

  /**
   * Upload additional receipts for an existing Porter expense to Azure Blob Storage
   */
  public static uploadReceipt(
    porterId: number,
    formData: FormData
  ): CancelablePromise<{
    message: string;
    data: PorterExpense;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/porter/${porterId}/receipt`,
      body: formData,
      errors: {
        400: "No files provided",
        404: "Porter expense not found",
        500: "Failed to upload receipt to Azure Blob Storage",
      },
    });
  }

  /**
   * Delete a Porter expense and all associated blobs from Azure Blob Storage
   */
  public static deleteExpense(id: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/porter/${id}`,
      errors: {
        404: "Porter expense not found",
        500: "Failed to delete expense",
      },
    });
  }

  /**
   * Delete a single receipt and its blob from Azure Blob Storage
   */
  public static deleteReceipt(receiptId: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/porter/receipt/${receiptId}`,
      errors: {
        404: "Receipt not found",
        500: "Failed to delete receipt",
      },
    });
  }
}
