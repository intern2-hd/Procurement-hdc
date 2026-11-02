import { MR } from "../../models/procurement/MR";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface UpdateVendorInformedBody {
  remarks?: string;
  /** Optional actionable date (format YYYY-MM-DD, sent only if po_received is true) */
  actionable_date?: string;
}

export class MRService {
  // List All MRs
  public static getAllMRs(page?: number, limit?: number, search?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr/all",
      query: {
        page: page,
        limit: limit,
        search: search,
      },
      errors: {
        500: "Internal Server Error.",
        204: "No MR Found.",
      },
    });
  }

  // List New MRs
  public static getNewMRs(page?: number, limit?: number, search?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr/new",
      query: {
        page: page,
        limit: limit,
        search: search,
      },
      errors: {
        500: "Internal Server Error.",
        204: "No MR Found.",
      },
    });
  }

  // Get a MR with ID
  public static getMR(id: number): CancelablePromise<MR> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr/${id}`,
      errors: {
        500: "Internal Server Error",
        204: `MR with ${id} is not present in Database`,
      },
    });
  }

  // Add New MR
  public static postCreateMR(body: {
    details: string;
    vendor_code: string;
    po_due_date: string;
    purchase_state: string;
    grn: boolean;
    is_advance: boolean;
    advance_bifurcation?: {
      // ✅ ADD THIS
      unit_type: "Percentage" | "Amount";
      value: number;
      due_date: string;
      calculated_amount: number;
    }[];
    sku_bifurcation: {
      sku: string;
      uom: string;
      rate: number;
      qty: number;
      amount_before_tax: number;
      tax: number;
      amount_after_tax: number;
    }[];
    extra_charges_bifurcation: {
      extra_charges: number;
      extra_charges_remarks?: string;
      tax: number;
      extra_charges_amount: number;
    }[];
    amount_bifurcation: {
      amount: number;
      amount_month: string;
    }[];
    delivery_timeline?: {
      delivery_label?: string;
      sku?: string;
      delivery_date: string;
      quantity: number;
    }[];
    logistic_details?: {
      logistic_cost_bearer?: string;
      logistic_vendor_percentage?: number;
      logistic_company_percentage?: number;
      logistic_mode_of_transport?: string;
    };
    total_amount: number;
    type: string;
    department: string;
    reason: string;
    location: string;
  }): CancelablePromise<Array<MR>> {
    return __request(OpenAPI, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/mr/create",
      errors: {
        400: "Bad Request - validation failed (advance/amount mismatch)",
        500: "Internal Server Error",
        403: "Vendor Code, Type, Reason, Department or Location does not exist",
      },
    });
  }

  // Edit MR
  public static patchEditMR(body: any): CancelablePromise<MR> {
    return __request(OpenAPI, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/mr/edit",
      errors: {
        400: "Validation failed.",
        403: "You are not authorized to edit this MR.",
        500: "Internal Server Error",
        204: "MR does not exist",
      },
    });
  }

  // Review an existing MR
  public static patchReviewMR(id: number): CancelablePromise<Array<MR>> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/mr/mr-review/${id}`,
      errors: {
        500: "Internal Server Error",
        204: "MR ID does not exist",
      },
    });
  }

  // Create PO of an existing MR
  public static patchPOCreate(
    id: number,
    body: {
      po_number: string;
    },
  ): CancelablePromise<Array<MR>> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/mr/po-create/${id}`,
      body: body,
      errors: {
        500: "Internal Server Error",
        204: "MR ID does not exist",
        403: "MR is not yet reviewed",
      },
    });
  }

  // Review PO of an existing MR
  public static patchPOReview(
    id: number,
    force: boolean = false,
  ): CancelablePromise<Array<MR>> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/mr/po-review/${id}`,
      body: { force },
      errors: {
        500: "Internal Server Error",
        204: "MR ID does not exist",
        403: "PO of MR is not yet created",
        409: "Vendor has overdue Purchase Orders",
      },
    });
  }

  // Approve PO of an existing MR
  public static patchPOApprove(
    id: number,
    remarks: string,
  ): CancelablePromise<Array<MR>> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/mr/po-approve/${id}`,
      body: { remarks: remarks },
      errors: {
        500: "Internal Server Error",
        204: "MR ID does not exist",
        403: "PO of MR is not yet reviewed",
      },
    });
  }

  public static getPurchaseOrders(): CancelablePromise<Array<MR>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr/purchase-orders",
      errors: {
        500: "Internal Server Error.",
        204: "No MR Found.",
      },
    });
  }
  public static postPurchaseOrderDownload(
    file_id: string,
  ): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr/purchase-order/download/${file_id}`,
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  // PO Upload of an existing MR
  public static patchPOUpload(
    id: number,
    poFile: File,
    challanFile?: File,
    force: boolean = false,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/mr/po-upload/${id}`,
      query: force ? { force: true } : undefined,
      formData: {
        file: poFile,
        ...(challanFile && { challan_file: challanFile }),
      },
      errors: {
        400: "PO validation failed",
        403: "Not authorized to force submit",
        409: "PO validation requires confirmation",
        500: "Internal Server Error",
      },
    });
  }

  // PO Download of an existing MR
  public static getPODownload(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr/po-download/${id}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getChallanDownload(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr/challan-download/${id}`,
      errors: {
        404: "Challan document not found",
        500: "Internal Server Error",
      },
    });
  }

  // Delete an existing MR
  public static deleteMR(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/mr/delete/${id}`,
      errors: {
        500: "Internal Server Error",
        204: "MR ID not Found",
      },
    });
  }

  /**
   * Updates the vendor_informed status for an MR and handles the PO tracking upsert logic.
   * @param mrid The ID of the MR to update.
   * @param body The data containing the PO received status, remarks, and actionable date.
   * @returns The updated MR object upon successful completion.
   */
  public static patchVendorInformedStatus(
    mrid: number,
    body: UpdateVendorInformedBody,
  ): CancelablePromise<MR> {
    return __request(OpenAPI, {
      method: "PATCH",
      // NOTE: Using the new backend path we designed. Ensure your Flask router matches.
      url: `/procurement/mr/mr-vendor-informed/${mrid}`,
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      errors: {
        500: "Internal Server Error during update.",
        404: `MR with ID ${mrid} does not exist.`,
        400: "Missing PO number or other invalid tracking data.",
      },
    });
  }

  /**
   * Fetch SKUs available for delivery timeline (Job Work SKUs or PR/MR bifurcated SKUs).
   */
  public static getTimelineSkus(
    mrid: number,
  ): CancelablePromise<{
    mrid: number;
    is_job_work: boolean;
    skus: Array<{
      skuid: number;
      sku: string;
      name: string;
      qty: number;
      rate?: number;
      tax?: number;
      process_type?: string | null;
      image_url?: string | null;
      source?: string;
    }>;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr/${mrid}/timeline-skus`,
      errors: {
        404: `MR with ID ${mrid} does not exist`,
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Submit Vendor Coordinator Review: Quality Terms, Delivery Timeline, Payment Timeline.
   */
  public static patchVendorCoordinatorReview(
    mrid: number,
    body: {
      vendor_coordinator?: number;
      apply_quality_return_terms: boolean;
      quality_return_terms?: any;
      delivery_timeline: Array<{
        delivery_label: string;
        delivery_date: string;
        skuid: number;
        quantity: number;
      }>;
      payment_timeline: Array<{
        payment_label: string;
        payment_date: string;
        amount: number;
        credit_days?: number;
        linked_delivery_label?: string;
      }>;
      logistic_details?: {
        logistic_mode_of_transport?: string | null;
        logistic_cost_bearer?: string | null;
        logistic_vendor_percentage?: number | null;
        logistic_company_percentage?: number | null;
      };
      logistic_mode_of_transport?: string | null;
      logistic_cost_bearer?: string | null;
      logistic_vendor_percentage?: number | null;
      logistic_company_percentage?: number | null;
    },
  ): CancelablePromise<MR> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/mr/vendor-coordinator-review/${mrid}`,
      body: body,
      errors: {
        400: "Invalid review data",
        404: `MR with ID ${mrid} does not exist`,
        500: "Internal Server Error",
      },
    });
  }

  // Approve Terms on Behalf of Vendor (Bhavin Solanki / Abhishek Chawda / Dev)
  public static approveTermsOnBehalf(
    mrid: number,
    remarks?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/mr/approve-terms-on-behalf/${mrid}`,
      body: { remarks },
      errors: {
        403: "Permission denied. Only Bhavin Solanki, Abhishek Chawda, or Dev can approve terms on behalf of vendor.",
        404: `MR with ID ${mrid} does not exist`,
        500: "Internal Server Error",
      },
    });
  }

  // Get Job Work Material Issue Status for MR
  public static getJobWorkMaterialStatus(mrid: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr/${mrid}/jobwork-material-status`,
      errors: {
        404: `MR with ID ${mrid} does not exist`,
        500: "Internal Server Error",
      },
    });
  }

  // Send Job Work Material Issue Reminder Email (Abhishek -> Prahlad, inv.ahmd, Bhuvi)
  public static sendJobWorkMaterialReminderEmail(
    mrid: number,
    body?: {
      note?: string;
      custom_note?: string;
      recipients?: string[];
      cc?: string[];
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/mr/${mrid}/request-jobwork-material-email`,
      body: body || {},
      errors: {
        400: "Failed to send reminder email",
        404: `MR with ID ${mrid} does not exist`,
        500: "Internal Server Error",
      },
    });
  }
}


