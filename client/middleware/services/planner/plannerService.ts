import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

export interface PlannerDrop {
  id: number;
  drop_number: number;
  vendor_dispatch_date: string | null;
  expected_date: string | null;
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
  is_inhouse?: boolean;
  is_procured?: boolean;
  priority?: "DIAMOND" | "HERO" | "NORMAL";
  target_inventory_qty?: number;
  ready_dates?: ReadyDateItem[];
  channel_targets?: ChannelTargetItem[];
}

export type ComponentDeliveryStatus =
  | "PROMISED"
  | "PROMISED_DELAYED"
  | "DISPATCHED"
  | "DELIVERY_DELAYED"
  | "DISPATCHED_DELAYED"
  | "RECEIVED"
  | "QC_DONE";

export interface PlannerReceipt {
  id?: number;
  component_sku: string;
  drop_id: number;
  quantity: number;
  original_quantity?: number;
  qc_passed_qty?: number;
  vendor_dispatch_date?: string | null;
  status?: ComponentDeliveryStatus;
  po_number?: string | null;
  awb?: string | null;
  is_received?: boolean;
}

export interface PlannerDispatch {
  bundle_sku_id: number;
  drop_id: number;
  dispatch_qty: number;
}

export interface ReadinessItem {
  sku: string;
  name: string;
  image_url: string | null;
  category: "raw_materials" | "in_house" | "procured" | "bundles";
  uom: string;
  target_qty: number;
  prior_consumed_qty: number;
  residual_avail_qty: number;
  residual_committed_qty: number;
  fulfilled_qty: number;
  shortage_qty: number;
  readiness_pct: number;
  status: "READY" | "PARTIAL" | "CRITICAL";
}

export interface ReadinessTierSummary {
  target_qty: number;
  prior_consumed_qty: number;
  residual_avail_qty: number;
  residual_committed_qty: number;
  fulfilled_qty: number;
  shortage_qty: number;
  readiness_pct: number;
  status: "READY" | "PARTIAL" | "CRITICAL";
  items_count: number;
  critical_count: number;
  items: ReadinessItem[];
}

export interface InventoryReadinessResponse {
  selected_month: string;
  available_months: string[];
  prior_months: string[];
  overall_readiness_pct: number;
  tiers: {
    raw_materials: ReadinessTierSummary;
    in_house: ReadinessTierSummary;
    procured: ReadinessTierSummary;
    bundles: ReadinessTierSummary;
  };
}

export class PlannerService {
  // --- Drops ---
  public static getDrops(
    forceSync: boolean = false,
  ): CancelablePromise<{ drops: PlannerDrop[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/planner/drops${forceSync ? "?force_sync=true" : ""}`,
    });
  }

  public static syncPlanner(): CancelablePromise<{
    status: string;
    message: string;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/planner/sync",
    });
  }

  public static createDrop(
    expected_date: string,
    vendor_dispatch_date?: string,
  ): CancelablePromise<PlannerDrop> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/planner/drops",
      body: { expected_date, vendor_dispatch_date },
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
    },
  ): CancelablePromise<PlannerDrop> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/planner/drops/${dropId}`,
      body: data,
    });
  }

  // --- SKUs ---
  public static getSavedSkus(): CancelablePromise<PlannerSavedSku[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/skus",
    });
  }

  public static getPlannerSkuDetails(
    forceSync: boolean = false,
  ): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/skus/details",
      query: forceSync ? { sync: true } : undefined,
    });
  }

  public static getInventoryReadiness(
    month?: string,
  ): CancelablePromise<InventoryReadinessResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/planner/inventory-readiness",
      query: month ? { month } : undefined,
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
