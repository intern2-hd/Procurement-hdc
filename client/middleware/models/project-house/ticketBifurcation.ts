export type TicketBifurcation = {
  project_id: number;
  parent_id: number;
  project_name: string; // primary key
  sku_id: number; // SKU/Product ID
  requester_id: number; // User ID who requested
  owner_id: number; // User ID assigned
  qty: number; // quantity
  uom?: string; // optional, unit of measure
  deadline_date?: string; // optional, ISO date string
  remarks?: string; // optional
  ticket_type: string; // optional
  is_new: boolean; // defaults to true
  state:
    | "raised"
    | "approved"
    | "in_production"
    | "in_packaging"
    | "completed"
    | "cancelled";
  status: string; // user-friendly state description
  approved_date?: string; // optional, ISO date string
  approved_by?: number; // User ID
  created_by: number; // User ID
  created_at: string; // ISO date string
  updated_by: number; // User ID
  updated_at: string;
  skus: {
    sku_id: number;
    qty: number;
    assigned_qty?: number;
    uom?: string;
    sent_qty?: number;
    completion_qty?: number;
    bin?: string | null;
    product_tally_voucher_no?: string | null;
    completion_history?: Array<{
      qty: number;
      delta?: number;
      updated_at?: string;
      updated_by_email?: string;
      tally_voucher_no?: string;
    }>;
  }[];
  start_date: string;
  completion_date?: string;
  status_remarks?: string;
  assigned_department?: string;
  channel?: string;
  currency?: string;
  sub_ticket_count: number;
  tally_voucher_no?: string | null;
  is_component_sheet_downloaded?: boolean;
  component_sheet_downloaded_at?: string | null;
  is_production_issue_confirmed?: boolean;
  production_issue_confirmed_at?: string | null;
  location?: string;
  revised_deadline?: string | null;
  activity_log?: string | null;
  follow_on_remarks?: string | null;
  is_locked?: boolean;
  myntra_status?: "po_uploaded" | "packing_uploaded" | "carton_uploaded" | null;
};
