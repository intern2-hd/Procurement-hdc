export interface MRPaymentTimeline {
  id?: number;
  mrid?: number;
  payment_label?: string;
  payment_date: string | Date;
  amount: number;
  credit_days?: number;
  linked_delivery_label?: string;
}
