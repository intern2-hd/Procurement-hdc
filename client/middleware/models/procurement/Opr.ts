export type PurchaseOrderRemark = {
  id: number;
  order_number: string;
  item_name: string;
  remark: string;
  created_at: string; // or Date if you parse it
};

export type Opr = {
  order_number: string;
  item_name: string;
  date: string; // or Date
  party_name: string;
  ordered_quantity: number;
  balance_quantity: number;
  rate?: number; // nullable
  value?: number; // nullable
  due_on?: string; // or Date, nullable
  revised_due_on?: string; // nullable
  overdue?: string; // nullable
  is_open: boolean;
  remarks: PurchaseOrderRemark[];
};
