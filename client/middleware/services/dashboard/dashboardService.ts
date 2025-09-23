import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import type { CancelablePromise } from "../../core/CancelablePromise";

// --- NEW: Define the structure of the API response for type safety ---
interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}

interface Scorecard {
  score_percentage: number;
  ticks: number;
  exclamations: number;
  crosses: number;
  total_metrics: number;
}

interface InventoryItemsResponse {
  data: any[]; // You can replace 'any' with a more specific Item type later
  pagination: Pagination;
}

interface InventoryScorecardResponse {
  one_day_scorecard: Scorecard;
  seven_day_scorecard: Scorecard;
  thirty_day_scorecard: Scorecard;
}

export class DashboardService {
  public static getInventoryItems(filters: {
    page?: number;
    per_page?: number;
    end_date?: string;
    product_type?: string;
    value?: string;
    utilization?: string;
    owner_name?: string;
    collection_id?: number;
    search_term?: string; // Added search term
  }): CancelablePromise<InventoryItemsResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/items", // <-- UPDATED URL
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
      },
    });
  }

  /**
   * Fetches only the calculated scorecard data.
   * @returns InventoryScorecardResponse
   */
  public static getInventoryScorecard(filters: {
    end_date?: string;
    product_type?: string;
    value?: string;
    utilization?: string;
    owner_name?: string;
    collection_id?: number;
    search_term?: string; // Added search term
  }): CancelablePromise<InventoryScorecardResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory/scorecard", // <-- NEW URL
      query: {
        // Note: No page or per_page for the scorecard
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
        search_term: filters.search_term || undefined,
      },
    });
  }
}
