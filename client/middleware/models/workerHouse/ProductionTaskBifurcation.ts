export type ProductionTask = {
  id: number;

  ticket_id?: number | null; // optional

  sku_id: number;
  sku_code?: string;
  product_name?: string;
  image_url?: string;

  worker_id: number;
  worker_name?: string;

  assigned_qty: number;
  completed_qty: number;

  status: "assigned" | "in_progress" | "completed" | "paused";

  created_at: string;

  flow_type?: "parallel" | "sequential";
  group_id?: string | null;
  step_number?: number;
  is_last_stage?: boolean;
  total_seconds?: number;

  // Worker replacement tracking
  is_replaced?: boolean;
  replaced_at?: string | null;
};