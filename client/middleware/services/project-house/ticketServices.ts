import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type StatusUpdateBody = {
  status: string;
};

export type UpdateCompletionSkusPayload = {
  is_final?: boolean;
  completion_skus: SkuCompletionQty[];
};
export type UpdateTallyVoucherPayload = {
  tally_voucher_no: string;
};

export type UpdateSentSkusPayload = {
  is_final?: boolean; // optional, as discussed
  sent_skus: {
    sku_id: number;
    qty: number;
  }[];
};
export type SkuCompletionQty = {
  sku_id: number;
  qty: number;
  bin?: string;
  assigned_qty?: number;
  sent_qty?: number;
  received_qty?: number;
  product_tally_voucher_no?: string | null;
};

export type SkuLineItem = {
  sku_id: number;
  qty: number;
};

export type SkuQty = {
  sku_id: number;
  qty: number;
};

export type AtomicTicketPayload = {
  ticketHeader: {
    owner_id: number;
    project_name: string;
    deadline_date: string;
    remarks?: string;
    Assigned_department: string;
    location?: string;
    // ticket_type is explicitly added by the frontend modal as 'Pendency'
  };
  skuLineItems: SkuLineItem[];
};

export class TicketServices {
  public static createAtomicPendencyTicket(
    body: AtomicTicketPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      // This is the dedicated atomic endpoint your backend team MUST implement
      url: "/project/ticket/create-pendency-ticket-batch",
      body: body,
      errors: {
        400: `Bad Request: Invalid ticket header or missing SKUs.`,
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal Server Error: Atomic transaction failed (Rollback).`,
      },
    });
  }

  // Update the 'body' type to allow FormData
  public static createTicket(body: FormData): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/ticket/ticket-creation",
      body: body, // body is now the FormData object containing JSON string + files
      errors: {
        403: `Ticket already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  // Required structural change in your TicketServices class:

  public static getTickets(
    type: "active" | "closed" = "active",
    location?: string,
    search?: string,
    page?: number,
    per_page?: number,
  ): CancelablePromise<any> {
    const query: Record<string, string> = { type };
    if (location && location !== "All") {
      query.location = location;
    }
    if (search) {
      query.search = search;
    }
    if (type === "closed") {
      if (page !== undefined) query.page = String(page);
      if (per_page !== undefined) query.per_page = String(per_page);
    }
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/all`,
      query,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getAllTicketsSubTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/all-tickets-with-subtickets`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  public static updateTicketSkus(
    ticketId: number,
    values: SkuQty[],
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/update-skus/${ticketId}`,
      body: {
        skus: values, // array of { sku_id, qty, uom }
      },
      errors: {
        400: ``, // allow backend message to pass through
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static getTicketById(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/ticket-details/${ticketId}`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getSubTickets(
    type: "active" | "closed" = "active",
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/all-sub-tickets?type=${type}`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Parent ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static updateTicketStatus(
    ticketId: number,
    body: StatusUpdateBody,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      // The backend endpoint was /project/ticket/ticket-status/<int:ticket_id>
      url: `/project/ticket/ticket-status/${ticketId}`,
      body: body, // body is { status: "New Status" }
      errors: {
        400: `Bad Request: Invalid status value or payload.`,
        403: `Forbidden: Only the ticket owner or admin can update the status.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static updateTicketCompletionSkus(
    ticketId: number,
    payload: UpdateCompletionSkusPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/update-completion-skus/${ticketId}`,
      body: payload,
      errors: {
        400: `Bad request: Invalid payload or SKU ID.`,
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket or SKUs not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static updateTicketSentSkus(
    ticketId: number,
    payload: UpdateSentSkusPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/update-sent-skus/${ticketId}`,
      body: payload,
      errors: {
        400: `Bad request: Invalid sent_skus payload.`,
        403: `Forbidden`,
        404: `Ticket or SKUs not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getTicketsSubTickets(ticket_id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/ticket-and-subtickets/${ticket_id}`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }
  public static unlockTicket(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/ticket/unlock-ticket/${ticketId}`,
      errors: {
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static updateTicketStartDate(
    ticket_id: number,
    body: { start_date: string },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/start-date/${ticket_id}`,
      body: body,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static updateTicketDetails(
    ticket_id: number,
    body: { project_name?: string; remarks?: string },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/update-details/${ticket_id}`,
      body: body,
      errors: {
        400: `Invalid input.`,
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static GlobalTicketSkus(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/sku-global-capacity`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  public static GenrateSkuExcel(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/generate-sku-excel`,
      errors: {
        500: `Internal server error`,
      },
    });
  }
  public static updateTallyVoucher(
    ticketId: number,
    body: UpdateTallyVoucherPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/update-tally-voucher/${ticketId}`,
      body,
      errors: {
        400: `Invalid voucher or ticket type`,
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static addFollowOn(
    ticket_id: number,
    body: { follow_on_remarks: string },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/ticket/ticket-add-follow-on/${ticket_id}`,
      body: body,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static ProductionTicket(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/production-tickets`,

      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static ProductionTicketDetails(ticket_id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/production-ticket-detail/${ticket_id}`,

      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }
  public static updateRevisedDeadline(
    ticketId: number,
    body: { revised_deadline: string },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/revised-deadline/${ticketId}`,
      body,
      errors: {
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static getTicketOverview(params?: {
    ticket_type?: string;
    owner_id?: number;
    view?: "main" | "sub" | "all";
  }): CancelablePromise<any> {
    const query: Record<string, string> = {};
    if (params?.ticket_type) query.ticket_type = params.ticket_type;
    if (params?.owner_id) query.owner_id = String(params.owner_id);
    if (params?.view) query.view = params.view;

    const qs = new URLSearchParams(query).toString();

    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/overview${qs ? `?${qs}` : ""}`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  public static GetUnallocatedProductionSkus(
    search?: string,
    location?: string
  ): CancelablePromise<any> {

    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/unallocated-production-skus`,

      query: {
        search,
        location,
      },

      errors: {
        500: `Internal server error`,
      },
    });
  }
  public static getPendingDispatchTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/pending-dispatch`,

      errors: {
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static markTicketDispatched(projectId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",

      url: `/project/ticket/${projectId}/mark-dispatched`,

      errors: {
        400: `Ticket already dispatched.`,
        403: `Forbidden: Token missing or invalid.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getMyOverdueTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/my-overdue-tickets`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  // ✅ Assembling (WH-Packaging) flow
  public static downloadAssemblingDeductionSheet(
    ticketId: number,
    binOverrides?: Record<number, string>,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/ticket/assembling/${ticketId}/download-deduction-sheet`,
      body: binOverrides ? { bin_overrides: binOverrides } : {},
      errors: {
        400: ``, // allow backend message to pass through
        403: `Forbidden`,
        404: `Ticket not found`,
        409: ``, // missing bin locations — backend message + missing_bin_skus passed through
        500: `Internal server error`,
      },
    });
  }

  public static confirmAssemblingProductionIssue(
    ticketId: number,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/assembling/${ticketId}/confirm-production-issue`,
      errors: {
        400: ``,
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static setAssemblingTallyVoucher(
    ticketId: number,
    body: UpdateTallyVoucherPayload,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/assembling/${ticketId}/tally-voucher`,
      body,
      errors: {
        400: ``,
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static saveAssemblingBundleReceivedQty(
    ticketId: number,
    payload: {
      is_final: boolean;
      completion_skus: {
        sku_id: number;
        qty: number;
        received_qty: number;
        product_tally_voucher_no?: string | null;
      }[];
      tally_voucher_no?: string;
      bin_overrides?: Record<number, string>;
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/ticket/assembling/${ticketId}/save-bundle-received-qty`,
      body: payload,
      errors: {
        400: ``,
        403: `Forbidden`,
        404: `Ticket not found`,
        409: ``, // missing bin locations — backend message + missing_bin_skus passed through
        500: `Internal server error`,
      },
    });
  }

  public static unlockAssemblingBundleQty(
    ticketId: number,
    requestBody?: {
      sku_vouchers?: Array<{ sku_id: number; tally_voucher_no: string }>;
      tally_voucher_no?: string;
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/ticket/assembling/${ticketId}/unlock-bundle-qty`,
      body: requestBody,
      mediaType: "application/json",
      errors: {
        400: ``,
        403: `Forbidden`,
        404: `Ticket not found`,
        500: `Internal server error`,
      },
    });
  }

  public static exportVinculumAdj(
    ticketId: number
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/ticket/export-vinculum-adj/${ticketId}`,

    });
  } // forces nextjs cache clear

  public static sendMatrixSnapshotWhatsApp(
    payload: {
      image_base64?: string;
      caption?: string;
      summary_image_base64?: string;
      summary_caption?: string;
      images?: Array<{ image_base64: string; caption?: string }>;
      targets?: string[];
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/ticket/whatsapp/send-matrix-snapshot`,
      body: payload,
      mediaType: "application/json",
      errors: {
        400: `Bad request`,
        403: `Forbidden`,
        500: `Internal server error`,
      },
    });
  }

  public static triggerPlanningMatrixWhatsApp(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/ticket/cron/planning-matrix-whatsapp`,
      errors: {
        400: `Bad request`,
        401: `Unauthorized`,
        403: `Forbidden`,
        500: `Internal server error`,
      },
    });
  }

}

