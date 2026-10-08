export interface MRDeliveryTimeline {
  id?: number;
  mrid?: number;
  skuid?: number;
  sku?: string;
  delivery_label?: string;
  delivery_date: string;
  quantity: number;
  delivery_date_formatted?: string;
}
