import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface BomComponentPayload {
  component_id: number;
  sku: string;
  quantity: number;
  unit_of_measure: string;
}

export interface JobWorkPlanItemPayload {
  sku_id: number;
  qty: number;
  vendor_id: number | string;
  vendor_rate: number;
  process_type?: string;
  deadline?: string; // ISO date "YYYY-MM-DD"
  remarks?: string;
  /** BOM components the user explicitly selected for this SKU (sent to PR) */
  selected_bom?: BomComponentPayload[];
}

export interface CreateJobWorkPlanPayload {
  plan_name: string;
  pr_id?: number;
  location?: string;
  items: JobWorkPlanItemPayload[];
}

export interface JobWorkPlanItemResponse {
  id: number;
  plan_id: number;
  sku_id: number;
  sku_code: string;
  image_url?: string | null;
  qty: number;
  vendor_id: number | null;
  vendor_name: string | null;
  vendor_rate: number;
  process_type: string | null;
  deadline: string | null;
  remarks?: string | null;
  completed_qty: number;
  settled_shortage_qty?: number;
  settlement_note?: string | null;
  is_settled?: boolean;
  status: string;
  material_issue_status?: "Pending" | "Draft" | "Final Issued";
  is_returns_confirmed?: boolean;
  returns_confirmed_at?: string | null;
  returns_confirmed_by?: number | null;
  returns_notes?: string | null;
  created_at: string;
  /** Previously saved BOM components (from job_work.bom_data) for restoring selections on edit */
  saved_bom?: { component_id?: number; sku: string; quantity: number; unit_of_measure: string }[];
}

export interface ReleasedPOInfo {
  mr_id: number;
  po_number: string | null;
  po_drive_id: string;
  po_download_link: string | null;
}

export interface JobWorkPlanResponse {
  id: number;
  plan_name: string;
  pr_id: number | null;
  is_pr_approved?: boolean;
  status: string;
  all_items_final_issued?: boolean;
  location: string;
  created_by: number | null;
  created_at: string;
  updated_at: string | null;
  items: JobWorkPlanItemResponse[];
  is_po_released?: boolean;
  po_drive_id?: string | null;
  po_download_link?: string | null;
  mr_id?: number | null;
  po_number?: string | null;
  released_pos?: ReleasedPOInfo[];
  gate_entries_count?: number;
  inward_action_label?: string;
  inward_action_badge?: string;
  is_returns_confirmed?: boolean;
  returns_confirmed_at?: string | null;
  returns_confirmed_by?: number | null;
  returns_notes?: string | null;
  closed_at?: string | null;
  closed_by?: number | null;
  closure_notes?: string | null;
  is_po_closed?: boolean;
  is_completed?: boolean;
}

export interface MaterialAllocationItem {
  component_id: number;
  component_sku: string;
  component_name: string | null;
  image_url?: string | null;
  uom: string;
  unit_bom_qty: number;
  total_required_qty: number;
  current_stock: number;
  issued_qty: number;
  returned_qty: number;
  allocations: {
    sku_id: number;
    sku_code: string | null;
    image_url?: string | null;
    plan_qty: number;
    vendor_id: number | null;
    vendor_name: string | null;
    process_type: string | null;
    required_qty: number;
  }[];
}

export class JobWorkPlanService {
  /**
   * Create a new Job Work Plan and persist it to the database.
   * POST /worker/job-work-plan/create
   */
  public static createPlan(
    body: CreateJobWorkPlanPayload
  ): CancelablePromise<{ data: JobWorkPlanResponse; message: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/worker/job-work-plan/create",
      body,
      mediaType: "application/json",
      errors: {
        400: "Bad Request – missing required fields",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Edit an existing Job Work Plan and synchronize linked PR.
   * PUT /worker/job-work-plan/<plan_id>/edit
   */
  public static updatePlan(
    planId: number,
    body: CreateJobWorkPlanPayload
  ): CancelablePromise<{ data: JobWorkPlanResponse; message: string }> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/worker/job-work-plan/${planId}/edit`,
      body,
      mediaType: "application/json",
      errors: {
        400: "Bad Request – cannot edit approved PR",
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch all Job Work Plans (newest first).
   * GET /worker/job-work-plan/all?search=<query>
   */
  public static getAllPlans(
    search?: string,
    location?: string
  ): CancelablePromise<{
    data: JobWorkPlanResponse[];
    total: number;
    message: string;
  }> {
    const query: Record<string, any> = {};
    if (search) query.search = search;
    if (location && location !== "All") query.location = location;

    return __request(OpenAPI, {
      method: "GET",
      url: "/worker/job-work-plan/all",
      query: Object.keys(query).length > 0 ? query : undefined,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch a single Job Work Plan by ID.
   * GET /worker/job-work-plan/<plan_id>
   */
  public static getPlanById(
    planId: number
  ): CancelablePromise<{ data: JobWorkPlanResponse; message: string }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/job-work-plan/${planId}`,
      errors: {
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch calculated raw material requirements for this Job Work Plan.
   * GET /worker/job-work-plan/<plan_id>/materials
   */
  public static getPlanMaterials(
    planId: number
  ): CancelablePromise<{
    data: MaterialAllocationItem[];
    total_components: number;
    message: string;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/job-work-plan/${planId}/materials`,
      errors: {
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Update the status of a Job Work Plan.
   * PATCH /worker/job-work-plan/<plan_id>/status
   */
  public static updateStatus(
    planId: number,
    status: string
  ): CancelablePromise<{ data: JobWorkPlanResponse; message: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/job-work-plan/${planId}/status`,
      body: { status },
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch all material issue records for a plan.
   * GET /worker/job-work-plan/<plan_id>/material-issues
   */
  public static getMaterialIssues(
    planId: number
  ): CancelablePromise<{ data: MaterialIssueRecord[]; total: number; message: string }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/job-work-plan/${planId}/material-issues`,
      errors: {
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Upsert material issue records for a plan.
   * PUT /worker/job-work-plan/<plan_id>/material-issues
   */
  public static upsertMaterialIssues(
    planId: number,
    issues: MaterialIssueUpsert[]
  ): CancelablePromise<{ data: MaterialIssueRecord[]; total: number; message: string }> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/worker/job-work-plan/${planId}/material-issues`,
      body: { issues },
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch gate entries linked to this Job Work Plan's PR (PR to Inward tracking).
   * GET /worker/job-work-plan/<plan_id>/inward-flow
   */
  public static getInwardFlow(
    planId: number
  ): CancelablePromise<{
    data: InwardGateEntry[];
    total: number;
    pr_id: number | null;
    po_number?: string | null;
    is_po_released?: boolean;
    po_download_link?: string | null;
    released_pos?: ReleasedPOInfo[];
    message: string;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/job-work-plan/${planId}/inward-flow`,
      errors: {
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch all PRs of type "Job Work" with their line items.
   * Used by the create form to optionally link a plan to an existing PR.
   * GET /worker/job-work-plan/job-work-prs
   */
  public static getJobWorkPRs(): CancelablePromise<{
    data: JobWorkPR[];
    total: number;
    message: string;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/worker/job-work-plan/job-work-prs",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Update the material issue status for a plan item (e.g. "Final Issued", "Draft", "Pending")
   * PATCH /worker/job-work-plan/{plan_id}/items/{item_id}/material-issue-status
   */
  public static updateItemMaterialIssueStatus(
    planId: number,
    itemId: number,
    status: "Pending" | "Draft" | "Final Issued"
  ): CancelablePromise<{ data: JobWorkPlanItemResponse; message: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/job-work-plan/${planId}/items/${itemId}/material-issue-status`,
      body: { status },
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Plan or item not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get all Job Work issued raw materials (issued_qty > 0 or extra_issued_qty > 0).
   * Used for the Job Work Tally Issue Voucher Dashboard.
   * GET /worker/job-work-plan/tally-issue-dashboard
   */
  public static getTallyIssueDashboard(location?: string): CancelablePromise<Array<JobWorkTallyComponentRow>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/worker/job-work-plan/tally-issue-dashboard",
      query: location ? { location } : undefined,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Get all Job Work returned raw materials (returned_qty > 0).
   * Used for the Job Work Tally Return Voucher Dashboard.
   * GET /worker/job-work-plan/tally-return-dashboard
   */
  public static getTallyReturnDashboard(location?: string): CancelablePromise<Array<JobWorkTallyComponentRow>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/worker/job-work-plan/tally-return-dashboard",
      query: location ? { location } : undefined,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Save a Tally voucher number to JobWorkMaterialIssue line(s).
   * Returns 409 if the voucher is already saved (duplicate prevention).
   * PATCH /worker/job-work-plan/save-tally-voucher
   */
  public static saveTallyVoucher(
    lineIds: number | number[],
    voucherNo: string,
    voucherType: "issue" | "return"
  ): CancelablePromise<any> {
    const ids = Array.isArray(lineIds) ? lineIds : [lineIds];
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/worker/job-work-plan/save-tally-voucher",
      body: {
        line_ids: ids,
        voucher_no: voucherNo,
        voucher_type: voucherType,
      },
      errors: {
        400: "Bad Request",
        404: "Line Not Found",
        409: "Voucher Already Exists (Duplicate Prevention)",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch gate receipts linked to this Job Work Plan, including BOM requirements per received qty.
   * GET /worker/job-work-plan/<plan_id>/gate-receipts
   */
  public static getGateReceipts(
    planId: number
  ): CancelablePromise<{
    data: JobWorkGateReceiptItem[];
    total: number;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/job-work-plan/${planId}/gate-receipts`,
      errors: {
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Update production voucher number on a single gate receipt.
   * PATCH /worker/job-work-plan/gate-receipt/<receipt_id>/production-voucher
   */
  public static updateProductionVoucher(
    receiptId: number,
    voucherNo: string,
    extra?: {
      gate_entry_id?: number;
      plan_id?: number;
      plan_item_id?: number;
      received_qty?: number;
      notes?: string;
    }
  ): CancelablePromise<{ message: string; receipt_id: number; production_voucher_no: string }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/job-work-plan/gate-receipt/${receiptId}/production-voucher`,
      body: {
        production_voucher_no: voucherNo,
        notes: extra?.notes,
        gate_entry_id: extra?.gate_entry_id,
        plan_id: extra?.plan_id,
        plan_item_id: extra?.plan_item_id,
        received_qty: extra?.received_qty,
      },
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Receipt Not Found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Update production voucher number for all receipts under a Gate Entry.
   * PATCH /worker/job-work-plan/gate-entry/<gate_entry_id>/production-voucher
   */
  public static updateGateEntryProductionVoucher(
    gateEntryId: number,
    voucherNo: string,
    planId?: number,
    notes?: string
  ): CancelablePromise<{ message: string; gate_entry_id: number; production_voucher_no: string; updated_count: number }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/job-work-plan/gate-entry/${gateEntryId}/production-voucher`,
      body: { production_voucher_no: voucherNo, plan_id: planId, notes },
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Gate Entry Receipts Not Found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Settle shortage on a JobWorkPlanItem (shortage write-off).
   * PATCH /worker/job-work-plan/<plan_id>/items/<item_id>/settle
   */
  public static settlePlanItem(
    planId: number,
    itemId: number,
    note: string,
    shortageQty?: number
  ): CancelablePromise<{
    message: string;
    item_id: number;
    completed_qty: number;
    settled_shortage_qty: number;
    settlement_note: string;
    status: string;
    plan_status?: string;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/job-work-plan/${planId}/items/${itemId}/settle`,
      body: { note, shortage_qty: shortageQty },
      mediaType: "application/json",
      errors: {
        404: "Plan or item not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Remove a raw material component from BOM for this SKU & plan.
   * DELETE /worker/job-work-plan/<plan_id>/items/<item_id>/components/<component_sku>
   */
  public static deletePlanComponent(
    planId: number,
    itemId: number,
    componentSku: string,
    deleteFromMaster: boolean = false
  ): CancelablePromise<{
    message: string;
    component_sku: string;
    plan_item_id: number;
  }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/worker/job-work-plan/${planId}/items/${itemId}/components/${encodeURIComponent(componentSku)}`,
      query: { delete_from_master: deleteFromMaster },
      errors: {
        404: "Plan or item not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Confirm raw material returns reconciliation (Prahlad).
   * POST /worker/job-work-plan/<plan_id>/confirm-returns
   */
  public static confirmReturns(
    planId: number,
    data: { plan_item_id?: number; note?: string; issues?: MaterialIssueUpsert[] }
  ): CancelablePromise<{ data: JobWorkPlanResponse; message: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/worker/job-work-plan/${planId}/confirm-returns`,
      body: data,
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Formally close a Job Work Plan.
   * POST /worker/job-work-plan/<plan_id>/close
   */
  public static closePlan(
    planId: number,
    data: { closure_note?: string; settle_shortages?: boolean; force?: boolean }
  ): CancelablePromise<{ data: JobWorkPlanResponse; message: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/worker/job-work-plan/${planId}/close`,
      body: data,
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Plan not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Trigger an email reminder from Bhuvi to Prahlad requesting Return Material entry.
   * POST /worker/job-work-plan/<plan_id>/gate-entry/<gate_entry_id>/request-return-email
   */
  public static requestReturnMaterialEmail(
    planId: number,
    gateEntryId: number,
    data: { note?: string; sku_code?: string } = {}
  ): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/worker/job-work-plan/${planId}/gate-entry/${gateEntryId}/request-return-email`,
      body: data,
      mediaType: "application/json",
      errors: {
        400: "Bad Request",
        404: "Plan or Gate Entry not found",
        500: "Internal Server Error",
      },
    });
  }
}

export interface GateReceiptBomRequirement {
  component_id?: number;
  component_sku: string;
  component_name?: string | null;
  unit_bom_qty: number;
  required_qty: number;
  uom: string;
}

export interface JobWorkGateReceiptItem {
  id: number;
  plan_id: number;
  plan_item_id: number | null;
  gate_entry_id: number;
  gate_entry_no?: string;
  in_time?: string | null;
  status?: string;
  vendor_name?: string | null;
  sku_code?: string | null;
  product_name?: string | null;
  plan_qty?: number;
  received_qty: number;
  completed_qty?: number;
  remaining_qty?: number;
  is_settled?: boolean;
  settled_shortage_qty?: number;
  settlement_note?: string | null;
  production_voucher_no?: string | null;
  notes?: string | null;
  bom_requirements: GateReceiptBomRequirement[];
}

export interface JobWorkTallyComponentRow {
  line_ids: number[];
  component_id: number;
  component_sku: string;
  component_name: string;
  uom: string;
  total_issued?: number;
  total_returned?: number;
  tally_issue_voucher_no: string | null;
  tally_return_voucher_no: string | null;
  plan_names?: string[];
}

export interface InwardGateEntry {
  id: number;
  gate_entry_no: string;
  po_number?: string | null;
  parcel_name: string | null;
  vendor_name: string | null;
  process_type: string | null;
  status: string;
  no_of_packets: number | null;
  bill_no: string | null;
  grn_number: string | null;
  purchase_booking_number: string | null;
  production_voucher_no?: string | null;
  gate_receipts?: JobWorkGateReceiptItem[];
  material_type: string | null;
  total_grn_qty: number | null;
  is_received_by_owner?: boolean;
  is_received_by_owner_at?: string | null;
  is_physical_invoice_checked?: boolean;
  physical_invoice_checked_at?: string | null;
  challan_uploaded_at?: string | null;
  is_challan_flow?: boolean;
  identified_items?: any;
  is_qc_required: boolean;
  qc_completed: boolean;
  is_grn_required: boolean;
  grn_done_at: string | null;
  invoice_received: boolean;
  invoice_received_at: string | null;
  purchase_booking_done_at: string | null;
  closed_at: string | null;
  in_time: string | null;
  location: string | null;
  remarks: string | null;
  skus: any;
}

export interface MaterialIssueRecord {
  id: number;
  plan_id: number;
  plan_item_id: number;
  component_sku: string;
  bom_target_qty: number;
  issued_qty: number;
  extra_issued_qty: number;
  tally_voucher_no: string | null;
  tally_return_voucher_no: string | null;
  returned_qty: number;
  consumption_qty: number;
  issued_by: number | null;
  updated_at: string | null;
}

export interface MaterialIssueUpsert {
  plan_item_id: number;
  component_sku: string;
  bom_target_qty: number;
  issued_qty: number;
  extra_issued_qty: number;
  tally_voucher_no?: string | null;
  tally_return_voucher_no?: string | null;
  returned_qty: number;
}

/** A single SKU line inside a Job Work PR */
export interface JobWorkPRItem {
  sku_id: number;
  sku_code: string | null;
  sku_name: string | null;
  qty: number;
  vendor_id: number | null;
  vendor_name: string | null;
  vendor_rate: number | null;
  process_type: string | null;
  bom_data: { sku: string; quantity: number; unit_of_measure: string; component_id?: number }[];
}

/** A Job Work type PR returned by GET /worker/job-work-plan/job-work-prs */
export interface JobWorkPR {
  pr_id: number;
  location: string | null;
  date: string | null;
  is_approved: boolean;
  is_reviewed: boolean;
  already_linked: boolean;
  items: JobWorkPRItem[];
}
