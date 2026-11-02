import { MRDeliveryTimeline } from "./MRDeliveryTimeline";
import { MRPaymentTimeline } from "./MRPaymentTimeline";

export type MR = {
  id: number;
  owner: number;
  date: string;
  grn: boolean;
  created_at: string;
  is_priority: boolean;

  details: string;
  vendor_code: number;
  vendor_name: string;
  purchase_state: string;
  total_amount: number;
  po_due_date: string;
  revised_po_due_date?: string;

  type: number;
  department: number;
  reason: number;
  location: number;

  payment_terms: string;

  // Delivery Timeline
  delivery_timeline?: MRDeliveryTimeline[];

  // Payment Timeline
  payment_timeline?: MRPaymentTimeline[];

  // Quality and Return Terms
  apply_quality_return_terms?: boolean;
  quality_return_terms?: {
    id?: number;
    mrid?: number;
    return_allowed?: boolean;
    replacement_allowed?: boolean;
    replacement_days_limit?: number;
    fault_tolerance_percentage?: number;
    transport_cost_responsibility?: "VENDOR" | "COMPANY" | "SPLIT";
    vendor_transport_percentage?: number;
    company_transport_percentage?: number;
    status?: string;
    approval_token?: string;
    token_expires_at?: string;
    vendor_response_at?: string;
    vendor_rejection_reason?: string;
    vendor_remarks?: string;
    mode_of_transportation?: string;
  };

  // Logistic Details (First Delivery Transportation)
  logistic_cost_bearer?: "VENDOR" | "COMPANY" | "SPLIT" | string;
  logistic_vendor_percentage?: number;
  logistic_company_percentage?: number;
  logistic_mode_of_transport?: string;

  vendor_phone?: string;

  mr_review_date: string;
  mr_review_by: number;

  // Vendor Coordinator Review Stage
  vendor_coordinator?: number;
  vendor_coordinator_name?: string;
  vendor_coordinator_review_date?: string;
  vendor_coordinator_review_by?: number;
  vendor_coordinator_review_date_formatted?: string;

  po_number: string;
  po_created_date: string;
  po_created_by: number;

  po_review_date: string;
  po_review_by: number;

  po_approved_date: string;
  po_approved_by: number;
  remarks: string;

  po_drive_id: string;

  purchase_booking_ref_number: string;
  purchase_booking_ref_date: string;
  snooze_date: string;

  rate: number;
  qty: number;

  po_released_date: string;
  vendor_informed_date: string;

  // Formatted fields
  po_created_date_formatted?: string;
  po_review_date_formatted?: string;
  po_approved_date_formatted?: string;
  mr_review_date_formatted?: string;
  po_released_date_formatted?: string;
  vendor_informed_date_formatted?: string;

  // PO Status
  is_open?: boolean;
  balance_quantity?: number;
  due_date?: string;

  // Job Work Material Issue Status
  is_jobwork_material_final_issued?: boolean;
  jobwork_plans?: Array<{
    id: number;
    plan_name: string;
    pr_id: number;
    status: string;
    location?: string;
    all_material_final_issued: boolean;
    items: Array<{
      id: number;
      sku_id: number;
      sku: string;
      product_name?: string;
      qty: number;
      material_issue_status: string;
    }>;
  }>;
};

