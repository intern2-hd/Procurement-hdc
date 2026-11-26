// File: client/middleware/services/DashboardService.ts

import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

// --- Type Definitions ---
interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}

// --- Inventory Types ---
interface InventoryScorecard {
  score_percentage: number;
  ticks: number;
  exclamations: number;
  crosses: number;
  zeros: number;
  total_metrics: number;
}
export interface ProductionRequirement {
  sku: string;
  name: string;

  demand: number;
  remaining: number;

  available_stock: number;
  net_required: number;

  is_inhouse: boolean;
  has_bom: boolean;
}

export interface BomTreeNode {
  sku: string;
  name: string;

  level: string; // "L-1", "L-2"
  uom: string | null;

  qty_per_unit: number;
  total_required: number;

  available_stock: number;
  net_required: number;
}

export interface MaterialRequirement {
  sku: string;
  name: string;
  uom: string | null;
  total_required: number;
  available_stock: number;
  net_required: number;
}

export interface BomComponent {
  component_sku: string;
  component_name: string;
  required_qty: number; // Quantity needed for one bundle (from ProductBombing.quantity)
  available_qty: number; // Current component stock (from Product.available_stock)
  in_assembly_actual_qty?: number;
  in_assembly_system_qty?: number;
  is_bundle_component?: boolean;
  /** Open PO + unreleased PR (procured) or net open ticket qty (in-house). */
  committed_qty?: number;
  /** True when the component's procurement type is In-House. */
  is_inhouse?: boolean;
  image_url: string | null;
  /** Component's own available warehouse stock (opening snapshot / godowns). */
  own_stock?: number;
  godown_stock?: number;
  godown_breakdown?: {
    gujarat?: number;
    manufacturing?: number;
    assembly?: number;
  };
  /** BOM tree level (1 for direct, 2 for subassembly child). */
  level?: number;
  /** Parent SKU in the multi-level BOM tree. */
  parent_sku?: string;
  /** True if leaf component / raw material. */
  is_leaf?: boolean;
  type?: string | null;
  uom?: string | null;
}

export interface BundleProduct {
  id: number; // Product.id
  sku: string; // Product.sku
  name: string; // Product.name
  image_url: string | null;
  available_qty: number; // Available stock of the bundle itself (Product.available_stock)
  in_assembly_qty?: number; // In assembly process qty (open Assembling tickets)
  committed_qty?: number; // In-transit pipeline (open production tickets for in-house, open PO + PR for procured, open assembling for bundles)

  // The calculated field is crucial
  calculated_available_qty: number; // Max number of bundles that can be assembled

  /** Virtually allocated against current/future hero targets (any revision). */
  allocated_qty?: number;
  /** Same figure split per target month, keyed "YYYY-MM". */
  allocated_by_month?: Record<string, number>;
  /** Live HeroAllocationBucket balance for this SKU. */
  unallocated_qty?: number;

  bom_components: BomComponent[];
  is_bundle?: boolean;
  is_inhouse?: boolean;
  is_procured?: boolean;
}
export type BundleInventoryResponse = BundleProduct[];

interface InventoryItemsResponse {
  data: any[];
  pagination: Pagination;
}

interface InventoryScorecardResponse {
  one_day_scorecard: InventoryScorecard;
  seven_day_scorecard: InventoryScorecard;
  thirty_day_scorecard: InventoryScorecard;
}

interface InventoryItemsByStatusResponse {
  items: {
    sku: string;
    name: string;
    image_url: string;

    // NEW — live stock (Product.available_stock)
    live_available_stock: number;

    // Historic stock (ProductDailyMetrics.available_stock)
    available_stock: number;
    min_stock: number;
    max_stock: number;

    average_run_rate: number;

    total_balance_quantity: number;
    has_open_po: string;
    due_dates: string[];

    // NEW — ticket summary fields
    total_pendency_ticket_qty: number;
    total_pendency_completed_qty: number;
    total_inventory_ticket_qty: number;
    total_inventory_completed_qty: number;
  }[];
}

interface StatusFilters extends BaseFilters {
  status_filter: string;
  status_date: string;
}

// --- NEW: Profitability Types ---
interface ProfitabilityScorecard {
  score_percentage: number;
  ticks: number;
  crosses: number;
  total_metrics: number;
}

interface ProfitabilityItemsResponse {
  data: any[]; // Define a specific type for profitability items later
  pagination: Pagination;
}

interface ProfitabilityScorecardResponse {
  scorecard: ProfitabilityScorecard;
}

interface ReliabilityScorecardResponse {
  score_percentage: number;
  ticks: number;
  crosses: number;
  total_products: number;
}
interface ReliabilityItemsResponse {
  data: any[];
  pagination: Pagination;
}

// --- NEW: Combined Types ---
export interface CombinedDashboardData {
  id: number;
  sku: string;
  name: string;
  image_url: string | null;
  collection_name: string;
  procurement_types: string[] | null;
  live_stock: number;
  avg_drr: number;
  highest_drr: number | null;
  max_stock: number;
  vendor_count: number;
  x_factor: number | null;
  vendor_names?: string | null;
  asp?: number | null;
  cop?: number | null;
  is_bundle?: boolean;
}

interface CombinedItemsResponse {
  data: CombinedDashboardData[];
  pagination: Pagination;
}

// --- Filter Types ---
interface BaseFilters {
  end_date?: string;
  product_type?: string;
  value?: string;
  utilization?: string;
  owner_name?: string;
  collection_id?: number;
  search_term?: string;
  procurement_type_ids?: number[];
  category_id?: number;
  subcategory_id?: number;
}

interface PaginationFilters extends BaseFilters {
  page?: number;
  per_page?: number;
}

// NEW: Add x_factor to filters
interface ProfitabilityFilters extends BaseFilters {
  x_factor?: number;
}
interface ProfitabilityPaginationFilters extends ProfitabilityFilters {
  page?: number;
  per_page?: number;
}

export interface CombinedFilters extends BaseFilters {
  special_view?: string;
  sort_by?: string;
  sort_dir?: string;
  vendor_counts?: number[];
  x_factor_min?: number;
  x_factor_max?: number;
}
export interface CombinedPaginationFilters extends CombinedFilters {
  page?: number;
  per_page?: number;
}

export class DashboardService {
  // --- Inventory Methods ---
  public static getInventoryItems(
    filters: PaginationFilters,
  ): CancelablePromise<InventoryItemsResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/items",
      query: {
        page: filters.page,
        per_page: filters.per_page,
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
        category_id: filters.category_id || undefined,
        subcategory_id: filters.subcategory_id || undefined,
      },
    });
  }

  public static getInventoryScorecard(
    filters: BaseFilters,
  ): CancelablePromise<InventoryScorecardResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/scorecard",
      query: {
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
        category_id: filters.category_id || undefined,
        subcategory_id: filters.subcategory_id || undefined,
      },
    });
  }

  public static getInventoryItemsByStatus(
    filters: StatusFilters,
  ): CancelablePromise<InventoryItemsByStatusResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/items_by_status", // The new URL
      query: {
        // It sends all the same filters as the other endpoints...
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
        category_id: filters.category_id || undefined,
        subcategory_id: filters.subcategory_id || undefined,
        // ...plus the two new filters for the modal
        status_filter: filters.status_filter,
        status_date: filters.status_date,
      },
    });
  }

  public static exportInventoryToCsv(filters: BaseFilters): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/items/export",
      query: {
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
        category_id: filters.category_id || undefined,
        subcategory_id: filters.subcategory_id || undefined,
      },
      // This is the correct way, matching the working ProductsService
      mediaType: "blob",
    });
  }

  // --- NEW: Profitability Methods ---
  public static getProfitabilityItems(
    filters: ProfitabilityPaginationFilters,
  ): CancelablePromise<ProfitabilityItemsResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/profitability/items",
      query: {
        page: filters.page,
        per_page: filters.per_page,
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        x_factor: filters.x_factor || undefined,
      },
    });
  }

  public static getProfitabilityScorecard(
    filters: ProfitabilityFilters,
  ): CancelablePromise<ProfitabilityScorecardResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/profitability/scorecard",
      query: {
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        x_factor: filters.x_factor || undefined,
      },
    });
  }
  public static getReliabilityScorecard(
    filters: BaseFilters,
  ): CancelablePromise<ReliabilityScorecardResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/reliability/scorecard",
      query: {
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
      },
    });
  }
  public static getReliabilityItems(
    filters: PaginationFilters,
  ): CancelablePromise<ReliabilityItemsResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/reliability/items", // Note the new URL
      query: {
        page: filters.page,
        per_page: filters.per_page,
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
      },
    });
  }

  // --- NEW: Combined Methods ---
  public static getCombinedItems(
    filters: CombinedPaginationFilters,
  ): CancelablePromise<CombinedItemsResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/combined/items",
      query: {
        page: filters.page,
        per_page: filters.per_page,
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
        procurement_type_ids: filters.procurement_type_ids || undefined,
        special_view: filters.special_view || undefined,
        sort_by: filters.sort_by || undefined,
        sort_dir: filters.sort_dir || undefined,
        vendor_counts: filters.vendor_counts || undefined,
        x_factor_min:
          filters.x_factor_min !== undefined ? filters.x_factor_min : undefined,
        x_factor_max:
          filters.x_factor_max !== undefined ? filters.x_factor_max : undefined,
      },
    });
  }
  public static getBundleInventory() // The service method now takes no arguments,
  // as the backend only needs Product.is_bundle=True.
  : CancelablePromise<BundleInventoryResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/bundles",
      // Crucially, the 'query' object is now EMPTY (or not included)
      // as we don't want to send end_date, product_type, etc.
    });
  }

  public static getIndividualSkus(): CancelablePromise<BundleProduct[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/individual-skus",
    });
  }

  public static uploadBOMMaster(file: File): CancelablePromise<any> {
    const formData = new FormData();
    formData.append("file", file);
    return __request(OpenAPI, {
      method: "POST",
      url: "/api/dashboard/production/upload-bom",
      body: formData,
    });
  }
  public static getProductionRequirements(month?: string): CancelablePromise<{
    data: ProductionRequirement[];
    warnings: { sku: string; reason: string }[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/production/sku-planning",
      query: {
        month: month || undefined,
      },
    });
  }

  public static getBomTree(
    sku: string,
    netRequired?: number,
  ): CancelablePromise<BomTreeNode[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/api/dashboard/production/bom-tree/${sku}`,
      query: {
        net_required: netRequired,
      },
    });
  }

  public static getAggregateMaterials(
    month?: string,
  ): CancelablePromise<MaterialRequirement[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/production/raw-materials",
      query: {
        month: month || undefined,
      },
    });
  }
  public static getProcurementOverview(
    start_date?: string,
    end_date?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/dashboard/overview",
      query: {
        start_date: start_date,
        end_date: end_date,
      },
    });
  }

  public static getProcurementDecisionMaking(
    start_date?: string,
    end_date?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/dashboard/decision-making",
      query: {
        start_date: start_date,
        end_date: end_date,
      },
    });
  }
}
