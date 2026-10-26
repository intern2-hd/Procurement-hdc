import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type SocialTicketStatus =
  | "Raised"
  | "Accepted"
  | "Completed"
  | "Closed"
  | "Cancelled";

export type SocialTicketType =
  | "Content"
  | "Creatives"
  | "Content + Creative";

const STATUS_SLUG: Record<SocialTicketStatus, string> = {
  Raised: "raised",
  Accepted: "accepted",
  Completed: "completed",
  Closed: "closed",
  Cancelled: "cancelled",
};

export class SocialTicketServices {
  /** Checks if ticket creation is locked due to pending completed main tickets */
  public static checkCreationLock(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/socialTicket/check-creation-lock",
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  public static createSocialTicket(body: FormData): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/socialTicket/social-ticket-creation",
      body: body,
      errors: {
        403: `Ticket already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  /** @deprecated Use getSocialTicketsByStatus for paginated per-tab data */
  public static getSocialTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/socialTicket/get-Allsocial-tickets",
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Fetch a paginated list of tickets for a specific status.
   * @param status  One of Raised | Accepted | Completed | Closed | Cancelled
   * @param page    1-based page number (default 1)
   * @param perPage Rows per page (default 25; pass 0 to return ALL)
   */
  public static getSocialTicketsByStatus(
    status: SocialTicketStatus,
    page: number = 1,
    perPage: number = 25,
    search: string = "",
    ownerId?: number,
    ticketType?: string
  ): CancelablePromise<any> {
    const slug = STATUS_SLUG[status];
    const query: Record<string, any> = { page, per_page: perPage };
    if (search.trim()) query.search = search.trim();
    if (ownerId) query.owner_id = ownerId;
    if (ticketType && ticketType !== "ALL") query.ticket_type = ticketType;
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/socialTicket/social-tickets/${slug}`,
      query,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  /** Returns distinct users (agents + requesters) for the given status tab. */
  public static getStatusUsers(
    status: SocialTicketStatus
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/socialTicket/social-tickets/${status}/users`,
      errors: {
        403: `Forbidden: Token missing or invalid.`,
        500: `Internal server error.`,
      },
    });
  }

  // ── Convenience wrappers ──────────────────────────────────────────────────

  public static getRaisedTickets(page = 1, perPage = 25, search = "", ownerId?: number, ticketType?: string) {
    return SocialTicketServices.getSocialTicketsByStatus("Raised", page, perPage, search, ownerId, ticketType);
  }

  public static getAcceptedTickets(page = 1, perPage = 25, search = "", ownerId?: number, ticketType?: string) {
    return SocialTicketServices.getSocialTicketsByStatus("Accepted", page, perPage, search, ownerId, ticketType);
  }

  public static getCompletedTickets(page = 1, perPage = 25, search = "", ownerId?: number, ticketType?: string) {
    return SocialTicketServices.getSocialTicketsByStatus("Completed", page, perPage, search, ownerId, ticketType);
  }

  public static getClosedTickets(page = 1, perPage = 25, search = "", ownerId?: number, ticketType?: string) {
    return SocialTicketServices.getSocialTicketsByStatus("Closed", page, perPage, search, ownerId, ticketType);
  }

  public static getCancelledTickets(page = 1, perPage = 25, search = "", ownerId?: number, ticketType?: string) {
    return SocialTicketServices.getSocialTicketsByStatus("Cancelled", page, perPage, search, ownerId, ticketType);
  }

  // ── Ticket mutation ───────────────────────────────────────────────────────

  public static updateSocialTicket(ticketId: number, data: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/project/socialTicket/update-social-ticket/${ticketId}`,
      body: data,
      errors: {
        404: `Ticket not found.`,
        500: `Server error during update.`,
      },
    });
  }

  public static getSocialTicketDetails(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/socialTicket/get-ticket-details/${ticketId}`,
      errors: {
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static addSocialRemark(
    ticketId: number,
    data: { remark_text: string }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/socialTicket/add-remark/${ticketId}`,
      body: data,
      errors: {
        400: `Remark text is required.`,
        404: `Ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }
}
