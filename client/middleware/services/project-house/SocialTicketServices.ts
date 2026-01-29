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
}