import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class CycleCountService {
  /**
   * Upload Main Stock Bin Allocation Spreadsheet (Excel/CSV)
   * @param file The Excel/CSV file to process
   */
  public static postUploadMainStock(file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);

    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/cycle-count/upload-main-stock",
      body: formData,
      errors: {
        400: "Invalid File Format or Columns",
        401: "Unauthorized",
        403: "Access Denied",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Create a Daily Cycle Count Batch from date & movement files
   * @param batchDate String in YYYY-MM-DD format
   * @param salesFile Optional sales report file
   * @param movementFile Optional stock movement file
   * @param adjustmentFile Optional stock adjustment report
   * @param transactionFile Optional single transaction report file
   * @param confirmLargeBatch Optional flag to proceed when batch size exceeds 400 SKUs
   */
  public static postCreateBatch(
    batchDate: string,
    salesFile?: File,
    movementFile?: File,
    adjustmentFile?: File,
    transactionFile?: File,
    confirmLargeBatch?: boolean
  ): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("batch_date", batchDate);
    if (salesFile) formData.append("sales_file", salesFile);
    if (movementFile) formData.append("movement_file", movementFile);
    if (adjustmentFile) formData.append("adjustment_file", adjustmentFile);
    if (transactionFile) formData.append("transaction_file", transactionFile);
    if (confirmLargeBatch) formData.append("confirm_large_batch", "true");

    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/cycle-count/create-batch",
      body: formData,
      errors: {
        400: "Today's stock not uploaded, completed batch already exists, or no SKUs found",
        401: "Unauthorized",
        403: "Access Denied",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get list of all cycle count batches
   */
  public static getBatches(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/warehouse/cycle-count/batches",
      errors: {
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get specific batch details (grouped by SKU) for Pending and Rectification tabs
   * @param batchId ID of the batch
   */
  public static getBatchDetails(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/cycle-count/batch/${batchId}`,
      errors: {
        404: "Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get batch details for Completed tab
   * @param batchId ID of the batch
   */
  public static getBatchCompleted(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/cycle-count/batch/${batchId}/completed`,
      errors: {
        404: "Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get batch details for Closed tab
   * @param batchId ID of the batch
   */
  public static getBatchClosed(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/cycle-count/batch/${batchId}/closed`,
      errors: {
        404: "Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Update the counted physical quantity for a specific bin item
   * @param itemId Batch Item ID
   * @param physicalQty Counted count
   */
  public static postUpdateItem(
    itemId: number,
    physicalQty: number
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/cycle-count/update-item",
      body: {
        item_id: itemId,
        physical_qty: physicalQty,
      },
      errors: {
        400: "Batch is completed and locked or invalid quantities",
        404: "Item not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Complete physical count verification SKU-wise (defaults empty bins to system qty)
   * @param batchId Batch ID
   * @param sku SKU code
   */
  public static postCompleteSku(
    batchId: number,
    sku: string
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/cycle-count/complete-sku",
      body: {
        batch_id: batchId,
        sku: sku,
      },
      errors: {
        400: "Batch completed and locked",
        404: "SKU not found in batch",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Add a new bin count dynamically for a SKU in a batch
   * @param batchId Batch ID
   * @param sku SKU code
   * @param bin Bin name
   * @param invBucket Inventory Bucket
   * @param physicalQty Physical counted qty
   */
  public static postAddBatchBin(
    batchId: number,
    sku: string,
    bin: string,
    invBucket: string,
    physicalQty?: number
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/cycle-count/add-batch-bin",
      body: {
        batch_id: batchId,
        sku: sku,
        bin: bin,
        inv_bucket: invBucket,
        physical_qty: physicalQty,
      },
      errors: {
        400: "Batch completed and locked or missing params",
        404: "SKU or Batch not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Rectify an unmatched SKU and close it
   */
  public static postRectifySku(
    batchId: number,
    sku: string,
    remarks: string,
    rectificationReason: string,
    rectifiedPhysicalQty?: number,
    rectifiedQtyMap?: Record<number, number>
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/cycle-count/rectify-sku",
      body: {
        batch_id: batchId,
        sku: sku,
        remarks: remarks,
        rectification_reason: rectificationReason,
        rectified_physical_qty: rectifiedPhysicalQty,
        rectified_qty_map: rectifiedQtyMap,
      },
      errors: {
        400: "Invalid parameters or invalid reason",
        404: "SKU or Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Upload Raw Material Inventory Batch (Excel/CSV)
   * @param file The Excel/CSV file to process
   */
  public static postUploadRmInventoryBatch(file: File, location: string = "Ahmedabad"): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("location", location);

    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/rm-cycle-count/upload-inventory-batch",
      body: formData,
      errors: {
        400: "Invalid File Format or Parameters",
        401: "Unauthorized",
        403: "Access Denied",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get list of all raw material cycle count batches
   * @param location Optional location filter (e.g. "Ahmedabad" or "Delhi")
   */
  public static getRmBatches(location?: string): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/warehouse/rm-cycle-count/list-raw-material-batches",
      query: location ? { location } : undefined,
      errors: {
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get raw material batch details
   * @param batchId ID of the batch
   */
  public static getRmBatchDetails(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/warehouse/rm-cycle-count/get-rm-batch-details",
      query: {
        id: batchId,
      },
      errors: {
        400: "Batch ID required",
        404: "Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Verify and auto-rectify raw material physical count
   */
  public static postVerifyRmSku(
    batchId: number,
    sku: string,
    physicalQty: number
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/rm-cycle-count/verify-rm-sku",
      body: {
        batch_id: batchId,
        sku: sku,
        physical_qty: physicalQty,
      },
      errors: {
        400: "Invalid parameters or negative quantity",
        404: "Batch or SKU not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Sync today's RM cycle count batch from currently available inventory stock
   */
  public static postSyncRmTodayBatch(options?: {
    lookback_days?: number;
    fallback_all_rm?: boolean;
    location?: string;
    force_sync?: boolean;
  }): CancelablePromise<any> {
    const payload = {
      ...(options || {}),
      ...(options?.location ? { location: options.location } : {}),
    };
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/rm-cycle-count/sync-today-batch",
      body: payload,
      errors: {
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Check if GodownInventory for this location has been updated today by Tally.
   * @param location "Ahmedabad" or "Delhi"
   */
  public static getRmLocationTallyStatus(
    location: string = "Ahmedabad"
  ): CancelablePromise<{
    location: string;
    godown_name: string;
    is_today: boolean;
    last_tally_updated_at: string | null;
    last_tally_formatted: string;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/warehouse/rm-cycle-count/tally-sync-status",
      query: { location },
      errors: {
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }


  /**
   * Download Excel template for a specific RM cycle count batch.
   * The Excel has SKU, Product Name, UOM, System Stock, Physical Count columns.
   * Prahlad fills in Physical Count and uploads it back.
   * @param batchId ID of the batch
   */
  public static getDownloadRmBatchExcel(batchId: number): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/rm-cycle-count/download-rm-batch-excel/${batchId}`,
      responseType: "blob",
      errors: {
        404: "Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    } as any);
  }

  /**
   * Upload filled Physical Count Excel to bulk-update batch item counts.
   * Triggers same auto-rectification as verify-rm-sku for each row.
   * @param batchId ID of the batch
   * @param file The filled Excel file
   */
  public static postUploadRmBatchCounts(batchId: number, file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("batch_id", String(batchId));
    formData.append("file", file);

    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/rm-cycle-count/upload-rm-batch-counts",
      body: formData,
      errors: {
        400: "Invalid File or Parameters",
        404: "Batch not found",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Download the Discrepancy / Mismatched Report Excel for a batch.
   * Only includes Auto-Rectified (Closed) items with SKU, UOM, Bin, Location, System Stock,
   * Physical Count, Difference, Difference %, Rectified At columns.
   * @param batchId ID of the batch
   */
  public static getDownloadRmBatchMismatchedExcel(batchId: number): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/rm-cycle-count/download-rm-batch-mismatched-excel/${batchId}`,
      responseType: "blob",
      errors: {
        404: "Batch not found or no mismatched items",
        401: "Unauthorized",
        500: "Internal Server Error",
      },
    } as any);
  }

  /**
   * Mark an RM cycle count batch as Verified (managerial sign-off).
   * Records verified_by (user) and verified_at (timestamp).
   * @param batchId ID of the batch to verify
   */
  public static postVerifyBatch(batchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/rm-cycle-count/verify-batch",
      body: { batch_id: batchId },
      errors: {
        400: "batch_id required",
        404: "Batch not found",
        401: "Unauthorized",
        403: "Access Denied",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Delete today's RM cycle count batch for a given location.
   * Cascade-deletes all batch items. Allows re-creation after config changes.
   * Only today's batch can be deleted.
   * @param location Location name e.g. "Ahmedabad" or "Delhi"
   */
  public static deleteRmTodayBatch(location: string = "Ahmedabad"): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/warehouse/rm-cycle-count/delete-today-batch",
      body: { location },
      errors: {
        404: "No batch found for today in this location",
        401: "Unauthorized",
        403: "Access Denied",
        500: "Internal Server Error",
      },
    });
  }
}
