import { Inventory } from "../../models/procurement/Inventory";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class InventoryService {
  // List all Inventory data
  public static getAllInventory(): CancelablePromise<Array<Inventory>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/inventory/list",
      errors: {
        500: "Internal Server Error",
        204: "No Inventory Data Found",
      },
    });
  }
  // List Inventory Data of only given SKUs
  public static getInventoryBySkus(
    skus: string[],
  ): CancelablePromise<Array<Inventory>> {
    const query = skus.length ? `?skus=${encodeURIComponent(skus.join(","))}` : "";

    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/inventory/skus${query}`,
      errors: {
        500: "Internal Server Error",
        400: "No SKUs Provided",
        204: "No Inventory in the Database",
      },
    });
  }
  // Bulk Upload Inventory data
  public static postBulkInventory(
    file: File,
    type?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/inventory/bulk",
      formData: {
        file: file,
        ...(type ? { type } : {}),
      },
      errors: {
        500: "Internal Server Error",
        400: "Unsupported File Format",
        402: "Wrong File Structure",
      },
    });
  }

  // Get last inventory upload time
  public static getLastUploadTime(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/inventory/last_upload_time",
      errors: {
        500: "Internal Server Error",
      },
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
      url: "/procurement/inventory/bulk/status",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  // Bulk Upload Godown Inventory data
  public static postBulkGodownInventory(
    file: File,
    location?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/inventory/godown/bulk",
      formData: {
        file: file,
        ...(location ? { location } : {}),
      },
      errors: {
        500: "Internal Server Error",
        400: "Invalid File / No Matched Items",
        409: "Upload Lock In Progress",
      },
    });
  }

  // Get last godown inventory upload time
  public static getGodownLastUploadTime(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/inventory/godown/last_upload_time",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  // List godown inventory items
  public static getGodownInventoryList(
    location?: string,
    search?: string,
  ): CancelablePromise<Array<any>> {
    const params = new URLSearchParams();
    if (location) params.append("location", location);
    if (search) params.append("search", search);
    const query = params.toString() ? `?${params.toString()}` : "";

    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/inventory/godown/list${query}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
