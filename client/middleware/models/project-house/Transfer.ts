export type Transfer = {
  id: number;
  status: "Draft" | "Sent" | "Completed" | "Cancelled";
  created_at: string;
  created_by_name: string;
  ticket_ids: number[];
  ticket_count: number;
  vinculum_batch_id?: string | null;
  vinculum_updated_at?: string | null;
  vinculum_updated_by?: string | null;
};

export type TransferDetails = {
  id: number;
  status: "Draft" | "Sent" | "Completed" | "Cancelled";
  vinculum_batch_id?: string | null;
  vinculum_updated_at?: string | null;
  vinculum_updated_by?: string | null;
  tickets_final: Record<string, boolean>;
  ticket_names?: Record<string, string>;
  skus: {
    transfer_ticket_id: number;
    ticket_id: number;
    sku_id: number;
    sku: string;
    product_name: string;
    image_url: string | null;
    uom: string;
    assigned_qty: number;
    sent_qty: number;
    received_qty: number;
    completion_qty: number;
    bin: string | null;
  }[];
};

export type TransferSkuDetails = TransferDetails["skus"][number];
