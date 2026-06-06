import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

export const HERO_CHANNELS = [
  "Shopify",
  "Blinkit",
  "Amazon UAE",
  "Nykaa",
  "Nykaa Fashion",
  "Myntraa",
  "AJIODS",
  "Amazon.in",
  "Flipkart",
  "Offline Orders",
] as const;

export type HeroChannel = (typeof HERO_CHANNELS)[number];

export interface HeroSKUCandidate {
  sku: string;
  name: string;
  asp: number;
  image_url: string | null;
}

export interface HeroSKURow {
  sku: string;
  name: string;
  asp: number;
  image_url: string | null;
  channels: Record<string, number>;
}

export interface HeroTargetPayloadItem {
  sku: string;
  channel: string;
  target_qty: number;
}

export class HeroPlannerService {
  /** Combined Finished Goods + Bundles for the SKU picker */
  public static getCandidates(): CancelablePromise<{
    candidates: HeroSKUCandidate[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/sku-candidates",
    });
  }

  /** Load hero targets grid for a month (YYYY-MM) */
  public static getTargets(month: string): CancelablePromise<{
    skus: HeroSKURow[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/targets",
      query: { month },
    });
  }

  /** Save / upsert all targets for the month */
  public static saveTargets(
    month: string,
    targets: HeroTargetPayloadItem[],
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/targets",
      body: { month, targets },
    });
  }

  /** Remove a SKU from the hero plan for the given month */
  public static deleteSKU(
    sku: string,
    month: string,
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/hero/targets/${encodeURIComponent(sku)}/${month}`,
    });
  }

  /** Bulk upload targets from a CSV or XLSX file */
  public static bulkUploadTargets(file: File): CancelablePromise<{
    message: string;
    saved: number;
    skipped: number;
    errors: string[];
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/targets/bulk-upload",
      formData: { file },
      mediaType: "multipart/form-data",
      errors: {
        400: "Bad Request: Check file format or columns.",
        500: "Internal server error.",
      },
    });
  }
}
