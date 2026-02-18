import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class PackingService {
  /**
   * Upload Warehouse Manifest Excel
   * @param file The Excel file to process
   * @returns CancelablePromise<any>
   */
  public static postUploadManifest(file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);

    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/packing/upload",
      body: formData, // No manual headers needed, __request handles it
      errors: {
        500: "Internal Server Error",
        403: "Access Denied",
        400: "Invalid File Format",
      },
    });
  }
  public static getOrderDetails(barcode: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/packing/order/${barcode}`,
      errors: {
        404: "Order not found in database",
        500: "Internal Server Error",
      },
    });
  }

  public static submitPackedOrder(body: {
    barcode: string;
    issues: Record<string, string>;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/packing/submit",
      body: body,
      errors: {
        400: "Order already processed",
        404: "Order not found",
      },
    });
  }
  public static getOrderEnquiry(query: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/warehouse/packing/enquiry/${query}`,
      errors: { 404: "No records found" },
    });
  }

  public static getImageIssueReport(
    start: string,
    end: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/warehouse/packing/report/image-issues",
      query: { start, end },
    });
  }

  public static sendReportEmail(body: {
    start: string;
    end: string;
    sku_data: any[];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/warehouse/packing/report/send-email",
      body: body,
    });
  }
}
