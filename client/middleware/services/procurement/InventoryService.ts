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
  public static postBulkInventory(file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/inventory/bulk",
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
}
