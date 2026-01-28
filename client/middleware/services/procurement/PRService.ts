import { PR } from "../../models/procurement/PR";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";

export class PRService {
  // List all PRs
  public static getClosedPRs(
    page: number = 1,
    limit: number = 20,
    search: string = "",
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/pr/all",
      query: {
        page,
        limit,
        search, // ⬅️ IMPORTANT
      },
      errors: {
        500: "Internal Server Error",
        204: "No PR Found",
      },
    });
  }

  // List NEW PRs
  public static getNewPRs(
    page: number = 1,
    limit: number = 20,
    search: string = "",
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/pr/new",
      query: {
        page,
        limit,
        search, // ⬅️ IMPORTANT
      },
      errors: {
        500: "Internal Server Error",
        204: "No PR Found",
      },
    });
  }
  // Get a PR with ID
  public static getPR(id: number): CancelablePromise<PR> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/pr/${id}`,
      errors: {
        500: "Internal Server Error",
        204: `PR with ${id} is not present in Database`,
      },
    });
  }

  // Add New PR
  public static postCreatePR(body: {
    sku_bifurcation: {
      sku: string;
      uom: string;
      qty: number;
      delivery_date: string;
      remarks: string;
    }[];

    extra_charges_bifurcation: {
      amount: number;
      tax: number;
      remarks: string;
    }[];
  }): CancelablePromise<PR> {
    return __request(OpenAPI, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/pr/create",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  // Edit PR
  public static patchEditPR(body: any): CancelablePromise<PR> {
    return __request(OpenAPI, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/pr/edit",
      errors: {
        500: "Internal Server Error",
        204: "PR does not exist",
        501: "RFQ ID does not exist",
      },
    });
  }

  public static patchPRReview(id: number): CancelablePromise<PR> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/pr/review/${id}`, // Matches the new backend endpoint
      // No request body needed as date/user is handled by backend
      errors: {
        500: "Internal Server Error",
        204: "PR ID does not exist",
        400: "PR already reviewed or approved",
      },
    });
  }

  // Approve PR
  public static patchPRApprove(id: number, remarks: string): CancelablePromise<PR> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/pr/approve/${id}`,
      body: { remarks: remarks },
      errors: {
        500: "Internal Server Error",
        204: "PR ID does not exist",
      },
    });
  }

  public static getApprovedPendingSkus(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/pr/approved-pending-skus",
      errors: {
        500: "Internal Server Error",
        204: "No eligible PRs found",
      },
    });
  }

  public static getApprovedRfqCompletedPendingMrs(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/pr/approved-rfq-completed-pending-mrs",
      errors: {
        500: "Internal Server Error",
        204: "No pending MRs or no fully RFQ-completed PRs found",
      },
    });
  }

  public static ExtraChargesBifurcation(
    body: any,
  ): CancelablePromise<ExtraChargesBifurcation> {
    return __request(OpenAPI, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: "/procurement/pr/extra-charges-bifurcation",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  // Delete PR
  public static deletePR(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/pr/delete/${id}`,
      errors: {
        500: "Internal Server Error",
        204: "PR ID not Found",
      },
    });
  }

  public static tracePRLifecycle(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/pr/trace/${id}`,
      errors: {
        500: "Internal Server Error",
        404: "PR not found",
      },
    });
  }
}
