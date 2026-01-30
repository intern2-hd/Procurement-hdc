import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class SocialTicketServices {
public static createSocialTicket(body: FormData): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "POST",
    url: "/project/socialTicket/social-ticket-creation",
    body: body, // body is now the FormData object containing JSON string + files
    errors: {
      403: `Ticket already exists.`,
      500: `Internal server error.`,
    },
  });
}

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

  // ✅ New: Add a Remark to a Social Ticket
  public static addSocialRemark(ticketId: number, data: { remark_text: string }): CancelablePromise<any> {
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