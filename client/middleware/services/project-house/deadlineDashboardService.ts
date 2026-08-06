import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

// ── Pendency item shape ─────────────────────────────────────────────────────
export type DashboardPendencySku = {
  sku: string;
  total_qty: number | null;
  open_qty: number | null;
  allocated_qty: number | null;
  pending_qty: number | null;
  product_name: string | null;
  image_url: string | null;
};

export type DashboardPendencyItem = {
  item_type: "pendency";
  extern_order_no: string;
  customer_name: string | null;
  order_date: string | null;
  order_status: string | null;
  priority_flag: boolean;
  actionable_date: string | null;
  actionable_date_updated_at: string | null;
  remarks: string | null;
  remarks_updated_at: string | null;
  transporter?: string | null;
  days_overdue: number;
  skus: DashboardPendencySku[];
  // Sensitive (may not be present)
  phone_number?: string | null;
  order_type?: string | null;
  order_amount?: number | null;
  ship_city?: string | null;
  ship_by_date?: string | null;
};

// ── Ticket item shape ───────────────────────────────────────────────────────
export type DashboardTicketSku = {
  sku: string;
  name: string | null;
  qty: number;
  completed_qty: number;
};

export type DashboardTicketItem = {
  item_type: "ticket";
  project_id: number;
  project_name: string | null;
  ticket_type: string;
  status: string;
  deadline_date: string | null;
  revised_deadline: string | null;
  effective_deadline: string | null;
  owner_name: string;
  requester_name: string;
  remarks: string | null;
  follow_on_remarks: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  created_at: string | null;
  days_overdue: number;
  skus: DashboardTicketSku[];
};

// ── Bucketed groups ─────────────────────────────────────────────────────────
export type BucketedItems<T> = {
  today: T[];
  overdue: T[];
  upcoming: T[];
};

export type DashboardSummary = {
  pendency_today: number;
  pendency_overdue: number;
  pendency_upcoming: number;
  tickets_today: number;
  tickets_overdue: number;
  tickets_upcoming: number;
};

// ── Full dashboard response ─────────────────────────────────────────────────
export type DeadlineDashboardResponse = {
  pendency: BucketedItems<DashboardPendencyItem>;
  tickets: BucketedItems<DashboardTicketItem>;
  summary: DashboardSummary;
};

// ── Remark payload ──────────────────────────────────────────────────────────
export type AddRemarkPayload =
  | {
      type: "ticket";
      ticket_id: number;
      remark: string;
    }
  | {
      type: "pendency";
      extern_order_no: string;
      sku?: string;
      remark: string;
    };

// ═══════════════════════════════════════════════════════════════════════════════
//  Service Class
// ═══════════════════════════════════════════════════════════════════════════════
export class DeadlineDashboardService {
  /**
   * Fetch the combined deadline dashboard data.
   */
  public static getDashboardData(): CancelablePromise<DeadlineDashboardResponse> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/ticket/deadline-dashboard",
      errors: {
        403: "Forbidden: Token missing or invalid.",
        500: "Internal server error.",
      },
    });
  }

  /**
   * Add a remark to a ticket or pendency item from the dashboard.
   */
  public static addRemark(
    payload: AddRemarkPayload,
  ): CancelablePromise<{ message: string; follow_on_remarks?: string; remarks?: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/ticket/deadline-dashboard/add-remark",
      body: payload,
      mediaType: "application/json",
      errors: {
        400: "Bad Request: Missing fields.",
        404: "Item not found.",
        500: "Internal server error.",
      },
    });
  }
}
