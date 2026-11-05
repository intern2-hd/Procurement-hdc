/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export type Vendor = {
  id: number;
  name: string;
};
export type Product = {
  /**
   * The unique identifier for the product.
   */
  id?: number;
  /**
   * The product's SKU.
   */
  sku?: string;
  /**
   * The name of the product.
   */
  name?: string;
  is_bundle?: boolean;
  /**
   * The category of the product.
   */
  category?: number;
  /**
   * The sub-category of the product.
   */
  sub_category?: number;
  /**
   * The barcode of the product.
   */
  barcode?: string;
  /**
   * The URL of the product's image.
   */
  image_url?: string;
  /**
   * The color of the product.
   */
  color?: string;
  /**
   * The size of the product.
   */
  size?: number;
  /**
   * The HSN code of the product.
   */
  hsn?: number;
  classification?: number;
  /**
   * The unit of measure for the product.
   */
  unit_of_measure?: string;
  /**
   * The material of the product.
   */
  material?: string;
  /**
   * The weight of the product.
   */
  weight?: number;
  /**
   * The height dimension of the product.
   */
  height_dimension?: number;
  /**
   * The width dimension of the product.
   */
  width_dimension?: number;
  /**
   * The length dimension of the product.
   */
  length_dimesnion?: number;

  calculated_mrp?: number;
  fnsku?: string;
  myntra_style_id?: string;
  myntra_sjit_style_id?: string;
  asin?: string;
  blinkit_item_code: string;
  nykaa_style_id?: string;
  nykaa_fashion_style_id?: string;
  mrp?: number;
  cop?: number;
  landing_price?: number;
  cogs?: number;
  description?: string;
  remark?: string;
  vendor_lead_time: number;
  moq: number;
  type: string;
  status: string;
  asp?: number;
  created_by?: number;
  updated_by?: number;
  value?: string | null;
  utilization?: string | null;
  min_stock?: number | null;
  max_stock?: number | null;
  available_stock?: number | null;
  daily_run_rate?: number | null;
  stock_updated_at?: string | null;
  preferred_vendors?: Vendor[] | null;
  is_product_approved?: boolean;
  approved_by_id?: number;
  approved_at?: string;
  created_at?: string;
  min_batch_qty?: number;
  procurement_types?: { id: number; name: string }[] | null;
  final_image_url?: string;
  created_in_vinculum?: boolean;
  created_in_tally?: boolean;
  requires_barcode_sku?: boolean;
  requires_dimensions?: boolean;
  has_bom?: boolean;
  is_bom_approved?: boolean;
  has_packaging_bom?: boolean;
  pending_actions?: string;
  competitor_price?: number | null;
  min_launch_qty?: number | null;
  purchase_unit_rate?: number | null;
  purchase_gst_pct?: number | null;
  shipping_unit_rate?: number | null;
  shipping_gst_pct?: number | null;
  labor_unit_rate?: number | null;
  labor_gst_pct?: number | null;
  npd_ticket_id?: number | null;
};
