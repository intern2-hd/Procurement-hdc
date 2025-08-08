export type Inventory = {
  id: number;
  sku: string;
  total_quantity: number;

  quantity_30_days: number;
  value_30_days: number;

  quantity_30_60_days: number;
  value_30_60_days: number;

  quantity_60_90_days: number;
  value_60_90_days: number;

  quantity_90_180_days: number;
  value_90_180_days: number;

  quantity_180_365_days: number;
  value_180_365_days: number;

  quantity_365_days: number;
  value_365_days: number;

  quantity_negative_stock: number;
};
