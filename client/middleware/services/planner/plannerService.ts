import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

export interface PlannerDrop {
  id: number;
  drop_number: number;
  vendor_dispatch_date: string | null;
  expected_date: string | null;
  dispatch_date: string | null;
}

export interface ReadyDateItem {
  month: string;
  channel_name: string;
  ready_by_date: string | null;
  qty: number;
}

export interface ChannelTargetItem {
  month: string;
  channel_name: string;
  inventory_qty: number;
  sales_qty: number;
  priority: "DIAMOND" | "HERO" | "NORMAL";
}

export interface PlannerSavedSku {
  id: number;
  product_id: number;
  sku: string;
  name: string;
  is_bundle: boolean;
  priority?: "DIAMOND" | "HERO" | "NORMAL";
  target_inventory_qty?: number;
  ready_dates?: ReadyDateItem[];
  channel_targets?: ChannelTargetItem[];
}

export interface PlannerReceipt {
  component_sku: string;
  drop_id: number;
  quantity: number;
}

export interface PlannerDispatch {
  bundle_sku_id: number;
  drop_id: number;
  dispatch_qty: number;
}

export class PlannerService {
  // --- Drops ---
  public static getDrops(): CancelablePromise<{ drops: PlannerDrop[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/drops",
    });
  }

  public static createDrop(
    expected_date: string,
    dispatch_date?: string,
  ): CancelablePromise<PlannerDrop> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/planner/drops",
      body: { expected_date, dispatch_date },
    });
  }

  public static deleteDrop(dropId: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/planner/drops/${dropId}`,
    });
  }

  public static updateDrop(
    dropId: number,
    data: {
      expected_date?: string;
      vendor_dispatch_date?: string;
      dispatch_date?: string;
    },
  ): CancelablePromise<PlannerDrop> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/planner/drops/${dropId}`,
      body: data,
    });
  }

  public static exportTemplate(): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/export-template",
      responseType: "blob",
    });
  }

  public static uploadTemplate(
    formData: FormData,
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/planner/upload-template",
      body: formData,
    });
  }

  // --- SKUs ---
  public static getSavedSkus(): CancelablePromise<PlannerSavedSku[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/skus",
    });
  }

  public static getPlannerSkuDetails(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/skus/details",
    });
  }

  // --- Data ---
  public static getPlannerData(): CancelablePromise<{
    receipts: PlannerReceipt[];
    dispatches: PlannerDispatch[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/data",
    });
  }

  public static updatePlannerData(data: {
    type: "receipt" | "dispatch";
    component_sku?: string;
    bundle_sku_id?: number;
    drop_id: number;
    quantity?: number;
  }): CancelablePromise<{ status: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/planner/update",
      body: data,
    });
  }

  public static bulkSavePlannerData(data: {
    receipts?: Array<{ component_sku: string; drop_id: number; quantity: number }>;
    dispatches?: Array<{
      bundle_sku_id: number;
      drop_id: number;
      quantity: number;
    }>;
  }): CancelablePromise<{ status: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/planner/bulk-save",
      body: data,
    });
  }
}
