import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface ProductionSlaReportResponse {
  summary: {
    total_skus: number;
    total_qty: number;
    date_range: {
      from: string;
      to: string;
    };
  };
  sla_pipeline: {
    avg_rm_to_vinculum_hours: number;
  };
  department_time: {
    department: string;
    skus_count: number;
    avg_seconds_per_unit: number;
    avg_time_per_unit: string;
    total_dept_hours: number;
    avg_dept_hours_per_sku: number;
    total_units: number;
  }[];
  bom_variance: {
    total_skus: number;
    skus_with_bom: number;
    skus_without_bom: number;
    positive_variance: {
      count: number;
      avg_pct: number;
    };
    negative_variance: {
      count: number;
      avg_pct: number;
    };
    perfect_match: number;
  };
  sku_details: {
    sku: string;
    product_name: string;
    ticket_id: number;
    ticket_name: string;
    qty: number;
    completion_date: string | null;
    avg_seconds_per_unit: number;
    bom_variance_pct: number;
  }[];
}

export class ProductionSlaService {
  public static getReport(
    fromDate: string,
    toDate: string
  ): CancelablePromise<ProductionSlaReportResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/production-sla/report`,
      query: {
        from_date: fromDate,
        to_date: toDate,
      },
      errors: {
        400: `Bad Request`,
        403: `Forbidden`,
        500: `Internal Server Error`,
      },
    });
  }
}
