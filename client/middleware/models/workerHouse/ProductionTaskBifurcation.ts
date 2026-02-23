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

  status: "assigned" | "in_progress" | "completed";

  created_at: string;
};