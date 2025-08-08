export type SkuRFQBifurcation = {
  id: number;
  rfqid: number;
  skuid: number;

  rate_suggested: number;
  qty_suggested: number;
  delivery_date_suggested: string;
  payment_terms_suggested: string;
};
