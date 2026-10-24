import { CancelablePromise } from "../../core/CancelablePromise";
import { request as __request } from "../../core/request";
import { OpenAPI } from "../../core/OpenAPI";

export class PrintLabelService {
  public static generateLabel(body: {
    sku: string[];
    price: number[];
    productName: string[];
    barcode: string[];
    category: string[];
    barcodetype: string[];
    quantity: number[];
    rm_types?: string[];
    rm_sizes?: string[];
    rm_bins?: string[];
    sizes?: string[];
    myntra_style_ids?: string[];
    make?: string[];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/barcode/print",
      body: body,
      mediaType: "application/json",
      headers: {
        "Content-Type": "application/json",
      },
      errors: {
        403: `Fabric code already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  public static openPdf(response: any): boolean {
    // If it's already a blob
    if (response instanceof Blob) {
      const url = URL.createObjectURL(response);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    }

    // If it's a string
    if (typeof response === "string") {
      let pdfBlob;

      // Method 1: Check if it's base64 encoded
      if (response.indexOf("base64") !== -1) {
        try {
          // Extract the base64 part
          const base64String = response.split(",")[1] || response;
          // Convert base64 to binary
          const binaryString = atob(base64String);
          // Create a byte array
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          // Create a blob from bytes
          pdfBlob = new Blob([bytes], { type: "application/pdf" });
        } catch (e) {
          console.error("Error processing base64 PDF:", e);
        }
      }
      // Method 2: Try as raw binary string (handles %PDF and others)
      else {
        try {
          const bytes = new Uint8Array(response.length);
          for (let i = 0; i < response.length; i++) {
            bytes[i] = response.charCodeAt(i) & 0xff;
          }
          pdfBlob = new Blob([bytes], { type: "application/pdf" });
        } catch (e) {
          console.error("Error processing binary string:", e);
        }
      }

      // If we successfully created a blob, open it
      if (pdfBlob && pdfBlob.size > 0) {
        const url = URL.createObjectURL(pdfBlob);
        window.open(url, "_blank");

        // Clean up
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      }
    }

    // If it's an ArrayBuffer or similar
    if (response instanceof ArrayBuffer || response instanceof Uint8Array) {
      const blob = new Blob([response as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    }

    return false;
  }
}
