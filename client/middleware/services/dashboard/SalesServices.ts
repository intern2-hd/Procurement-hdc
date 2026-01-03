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
  display_value: number;
  // Dynamic fields from the updated API
  type: "Quantity" | "Revenue";
  yesterday: number;
  period_7d: number;
  period_30d: number;
  // Optional: Keep these if you still send them,
  // but 'yesterday', 'period_7d', and 'period_30d' are now the primary fields
  qty_yesterday?: number;
  revenue_yesterday?: number;
  drr: number;
  value_tag: string;
  utilization_tag: string;
  lead_time: number;
}

export interface ChannelMatrix {
  channel: string;
  products: Top80Product[];
  total_metric: number;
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
  public static getTop80Matrix(
    metric: "qty" | "revenue",
  ): CancelablePromise<ChannelMatrix[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/sales/dashboard/top-80-matrix",
      query: { metric },
    });
  }
}
