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

interface PaginatedInventoryResponse {
  data: any[]; // You can replace 'any' with a more specific type if you have one
  pagination: Pagination;
  scorecard: Scorecard;
}

export class DashboardService {
  public static getInventoryData(filters: {
    page?: number;
    per_page?: number;
    end_date?: string; // Add end_date
    product_type?: string;
    value?: string;
    utilization?: string;
    owner_name?: string;
    collection_id?: number;
  }): CancelablePromise<PaginatedInventoryResponse> {
    // Update the return type
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/dashboard/inventory",
      query: {
        // Pass all parameters to the backend
        page: filters.page,
        per_page: filters.per_page,
        end_date: filters.end_date,
        product_type: filters.product_type || undefined,
        value: filters.value || undefined,
        utilization: filters.utilization || undefined,
        owner_name: filters.owner_name || undefined,
        collection_id: filters.collection_id || undefined,
      },
    });
  }
}
