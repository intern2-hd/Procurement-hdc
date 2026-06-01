// File: client/middleware/services/SalesService.ts

import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

// NOTE: Copied common types from DashboardService.ts to make this file self-contained.
// --- Common Type Definitions ---
interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}

interface BaseFilters {
  end_date?: string;
  product_type?: string;
  value?: string;
  utilization?: string;
  owner_name?: string;
  collection_id?: number;
  search_term?: string;
}

export interface Top80Product {
  sku: string;
  name: string;
  image: string;
  live_inv: number;
  min_max: string;
  drr: number;
  lead_time: number;
  value_tag: string;
  utilization_tag: string;
  // New: All metrics included in one object for instant frontend switching
  qty_yesterday: number;
  qty_7d: number;
  qty_30d: number;
  rev_yesterday: number;
  rev_7d: number;
  rev_30d: number;
}

export interface ChannelMatrix {
  channel: string;
  products: Top80Product[];
  total_revenue_yesterday: number;
  total_qty_yesterday: number;
  gmv: number;
  sale_amount: number;
  aov: number;
  asp: number;
  units_sold: number;
  total_orders: number;
  basket_size: number;
  marketing?: {
    [key: string]: number;
  };
}

// NEW: Interface for the pre-calculated backend insights
export interface Top80Insights {
  critical_sku_count: number;
  total_unique_skus: number;
  top_movers: {
    qty: TopMover[];
    revenue: TopMover[];
  }; // Changed from a single object to a list
  stock_alerts: StockAlert[]; // NEW: The actual list of items at risk
}
export interface StockAlert {
  sku: string;
  name: string;
  days_left: number;
  lead_time: number;
  safety_gap: number;
  live_inv: number;
  drr: number;
  channel?: string; // Optional: depending on if you want to show which channel triggered it
}
export interface TopMover {
  sku: string;
  value: number;
}

export interface Top80Response {
  channels: ChannelMatrix[];
  insights: Top80Insights;
}

export interface MTDChannelData {
  channel_name: string;
  qty_mtd: number;
  revenue_mtd: number;
  target: number;
}

export interface MTDDashboardItem {
  sku: string;
  product_name: string;
  image_url?: string;
  sales_owner: string;
  category: string;
  channels: MTDChannelData[]; // This list allows the frontend to map columns dynamically
}

export interface MTDResponse {
  data: MTDDashboardItem[];
  last_updated: string; // From AppSettings
  available_channels: string[]; // To help build the table header
  selected_month: string; // "YYYY-MM" format
  available_months: string[]; // All months with data
}

export interface OverstockItem {
  sku: string;
  image_url?: string;
  owner: string;
  min_stock: number;
  max_stock: number;
  available_stock: number;
  overstock_qty: number;
  cop: number;
  stuck_capital: number;
}

export interface LowInventoryItem {
  sku: string;
  image_url?: string;
  owner: string;
  available_stock: number;
  drr: number;
  lead_time: number;
  days_left: number;
  priority: "CRITICAL" | "WARNING";
}

export interface RiskSkusResponse {
  overstock: OverstockItem[];
  low_inventory: LowInventoryItem[];
}
interface PaginationFilters extends BaseFilters {
  page?: number;
  per_page?: number;
}

// --- NEW: Sales Dashboard Specific Types ---
interface DailySalesMetric {
  date: string;
  total_quantity: number;
}

interface SalesDashboardItem {
  id: number;
  sku: string;
  image_url?: string;
  value: string;
  utilization: string;
  owner_name: string;
  collection_name: string;
  channel: string;
  daily_metrics: DailySalesMetric[];
}

interface SalesItemsResponse {
  data: SalesDashboardItem[];
  pagination: Pagination;
}

interface SalesPaginationFilters extends PaginationFilters {
  channels?: string; // Comma-separated list of channel names
}

export class SalesService {
  /**
   * Upload a CSV/Excel file to bulk import sales data.
   * @param file The file to upload.
   * @returns any The result of the import operation.
   * @throws ApiError
   */
  public static postSalesBulkImport(file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/sales/import`,
      formData: {
        file: file,
      },
      mediaType: "multipart/form-data",
      errors: {
        400: `Bad Request: The file may be missing or have incorrect columns.`,
        500: `Internal server error.`,
      },
    });
  }

  // --- NEW: Method for Sales Dashboard ---
  /**
   * Fetch paginated and filtered data for the sales dashboard.
   * @param filters The filters to apply to the query.
   * @returns SalesItemsResponse The sales data and pagination info.
   * @throws ApiError
   */
  public static getSalesDashboardItems(
    filters: SalesPaginationFilters,
  ): CancelablePromise<SalesItemsResponse> {
    return __request(OpenAPI, {
      method: "GET",
      // --- THIS LINE IS THE FIX ---
      url: "/sales/dashboard/items", // REMOVED the incorrect /api/v1 prefix
      // ---------------------------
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
        channels: filters.channels || undefined,
      },
    });
  }
  public static getSalesChannels(): CancelablePromise<{
    channels: string[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/channels",
    });
  }
  public static postTop80SalesBulkImport(file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/sales/import-top-80`, // This matches the new backend route
      formData: {
        file: file,
      },
      mediaType: "multipart/form-data",
      errors: {
        400: `Bad Request: Missing file or incorrect columns.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getTop80AvailableDates(): CancelablePromise<{
    dates: string[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/top-80-dates",
    });
  }

  public static getTop80Matrix(
    metric: "qty" | "revenue",
    date?: string,
  ): CancelablePromise<Top80Response> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/top-80-matrix",
      query: {
        date: date || undefined, // backend defaults to latest
      },
    });
  }

  public static postMTDSalesBulkImport(file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/sales/import-mtd`,
      formData: {
        file: file,
      },
      mediaType: "multipart/form-data",
      errors: {
        400: `Bad Request: Check file columns or format.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Fetch the MTD data for the grid view.
   * @param month Optional month filter in "YYYY-MM" format. Defaults to current month on backend.
   * @returns MTDResponse The pivoted MTD data including channels and targets.
   * @throws ApiError
   */
  public static getMTDDashboardData(
    month?: string,
  ): CancelablePromise<MTDResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/mtd-matrix",
      query: {
        month: month || undefined,
      },
    });
  }
  public static getRiskSkus(): CancelablePromise<RiskSkusResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/risk-skus",
    });
  }

  public static exportMTDPerformance(month?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/mtd-matrix/export",
      query: {
        month: month || undefined,
      },
      mediaType: "blob",
    });
  }

  public static exportRiskSkus(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/risk-skus/export",
      mediaType: "blob",
    });
  }

  public static getMTDAvailableMonths(): CancelablePromise<{ months: string[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/mtd-months",
    });
  }
}
