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
  channels: Record<
    string,
    {
      sales_qty: number;
      inventory_qty: number;
      mtd_qty?: number;
      mtd_amount?: number;
      priority?: string;
    }
  >;
}

export interface HeroTargetPayloadItem {
  sku: string;
  channel: string;
  sales_qty: number;
  inventory_qty: number;
  priority: string;
}

export interface HeroAllocationLog {
  qty: number;
  timestamp: string | null;
  allocated_by: string;
}

export interface HeroAllocationData {
  total_allocated: number;
  logs: HeroAllocationLog[];
}

export interface HeroPlanningItem {
  product_id: number;
  sku: string;
  name: string;
  image_url: string | null;
  total_target: number;
  available_stock: number;
  open_po_qty: number;
  pr_pending_qty: number;
  prior_target_deduction: number;
  net_required: number;
  current_net_required?: number;
  procurement_types: string[];
  is_inhouse: boolean;
  has_bom?: boolean;
  pr_ids?: number[];
  po_numbers?: string[];
  planned_qty?: number;
  rm_multipliers?: Record<string, number>;
  priority?: string;
}

export interface HeroBOMNode {
  sku: string;
  name: string;
  image_url: string | null;
  level: string;
  uom: string | null;
  qty_per_unit: number;
  total_required: number;
  available_stock: number;
  net_required: number;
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
    locked: boolean;
    allocations: Record<string, Record<string, HeroAllocationData>>;
    progress_date?: string;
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
    past_month_skipped?: number;
    created_skus_count?: number;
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

  /** Check whether a month is manually locked */
  public static getLockStatus(
    month: string,
  ): CancelablePromise<{ month: string; locked: boolean }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/lock-status",
      query: { month },
    });
  }

  /** Toggle (lock ↔ unlock) a month. Admin only (role 7 or user_id 11). */
  public static toggleLockMonth(
    month: string,
  ): CancelablePromise<{ month: string; locked: boolean }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/lock-month",
      body: { month },
      errors: {
        403: "Forbidden: You do not have permission to lock/unlock months.",
        400: "Bad Request: Cannot lock a past month.",
      },
    });
  }

  /** Get allocation history for a specific month */
  public static getAllocations(month: string): CancelablePromise<{
    allocations: Record<string, Record<string, HeroAllocationData>>;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/allocations",
      query: { month },
    });
  }

  // ── Planning Phase APIs ───────────────────────────────────────

  public static getAvailablePlanningMonths(): CancelablePromise<{
    available: string[];
    planned: string[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/planning/available-months",
    });
  }

  public static getPlanningData(
    months: string,
    skus?: string,
  ): CancelablePromise<{
    procured: HeroPlanningItem[];
    inhouse: HeroPlanningItem[];
    raw_materials_catalog?: Record<string, any>;
    // Raw-material demand contributed directly by bundle components (sku -> qty),
    // fixed by target/months selection. Must be resent on every
    // calculateRawMaterials call so it isn't dropped from the totals.
    bundle_rm_targets?: Record<string, number>;
    warnings: { sku: string; reason: string }[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/planning",
      query: { months, skus },
    });
  }

  public static getLockedPlanningData(plan_id: number): CancelablePromise<{
    procured: HeroPlanningItem[];
    inhouse: HeroPlanningItem[];
    warnings: any[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/hero/planning/locked-data/${plan_id}`,
    });
  }

  public static updateProcurementType(
    sku: string,
    procurementType: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/hero/planning/sku/${sku}/procurement-type`,
      body: { procurement_type: procurementType },
    });
  }

  public static getPlanningBomTree(
    sku: string,
    net_required: number,
  ): CancelablePromise<HeroBOMNode[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/hero/planning/bom-tree/${encodeURIComponent(sku)}`,
      query: { net_required },
    });
  }

  public static calculateRawMaterials(
    skusWithNetRequired: Record<string, number>,
    bundleRmTargets?: Record<string, number>,
  ): CancelablePromise<Record<string, any>> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/calculate-raw-materials",
      body: {
        skus_with_net_required: skusWithNetRequired,
        bundle_rm_targets: bundleRmTargets || {},
      },
    });
  }

  public static lockPlanning(
    months: string[],
    plans: any[],
    status: string,
    plan_id?: number,
    plan_name?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/lock",
      body: { months, plans, status, plan_id, plan_name },
    });
  }

  public static getLockedPlans(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/planning/locked",
    });
  }

  public static updatePlanStatus(
    plan_id: number,
    status: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/hero/planning/update-status",
      body: { plan_id, status },
    });
  }

  public static linkDocument(
    plan_id: number,
    document_type: string,
    document_id: number,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/link-document",
      body: { plan_id, document_type, document_id },
    });
  }

  public static raiseHeroPR(
    plan_id: number,
    months: string[],
    plan_name: string,
    items: { sku: string; qty: number }[],
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/raise-pr",
      body: { plan_id, months, plan_name, items },
    });
  }

  public static raiseHeroPurchaseList(
    plan_id: number,
    months: string[],
    plan_name: string,
    items: { sku: string; qty: number }[],
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/raise-purchase-list",
      body: { plan_id, months, plan_name, items },
    });
  }

  public static raiseHeroTicket(
    plan_id: number,
    months: string[],
    plan_name: string,
    items: { sku: string; qty: number }[],
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/raise-ticket",
      body: { plan_id, months, plan_name, items },
    });
  }

  public static addSupplementarySku(
    plan_id: number,
    sku: string,
    qty: number,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/add-supplementary-sku",
      body: { plan_id, sku, qty },
    });
  }

  public static getUnallocated(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hero/planning/unallocated",
    });
  }

  public static getUnallocatedLogs(
    sku: string,
    page: number = 1,
    limit: number = 15,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/hero/planning/unallocated-logs/${encodeURIComponent(sku)}`,
      query: { page, limit },
    });
  }

  public static getAllocationContext(sku: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/hero/planning/allocation-context/${sku}`,
    });
  }

  public static allocateStock(payload: {
    sku: string;
    target_allocations: any[];
    pendency_qty: number;
    bundle_reserved_qty?: number;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/planning/allocate",
      body: payload,
    });
  }

  /** Export channel-wise XLSX report for a given month */
  public static exportReport(
    month: string,
    channels: string[],
  ): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hero/targets/export-report",
      body: { month, channels },
    });
  }
}
