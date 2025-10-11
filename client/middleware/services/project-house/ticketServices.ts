import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";


export class TicketServices{



    public static createTicket(body:TicketBifurcation ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/project/ticket/ticket-creation',
            body: body,
            errors: {
                403: `Ticket already exists.`,
                500: `Internal server error.`,
            },
        });
    }

    // Required structural change in your TicketServices class:

public static getTickets(): CancelablePromise<any> {
    
    return __request(OpenAPI, {
        method: 'GET',
        url: '/project/ticket/all',
        
        errors: {
            403: `Forbidden: Token missing or invalid.`,
            500: `Internal server error.`,
        },
    });
}

public static updateTicketSkus(ticketId: number, values: SkuQty[]): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "PUT",
        url: `/project/ticket/update-skus/${ticketId}`,
        body: {
            skus: values, // array of { sku_id, qty, uom }
        },
        errors: {
            400: `Bad request: Invalid payload.`,
            403: `Forbidden: Token missing or invalid.`,
            404: `Ticket not found.`,
            500: `Internal server error.`,
        },
    });
}

public static getTicketById(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: 'GET',
        url: `/project/ticket/ticket-details/${ticketId}`,
        errors: {
            403: `Forbidden: Token missing or invalid.`,
            404: `Ticket not found.`,
            500: `Internal server error.`,
        },
    });
}

public static getSubTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: 'GET',
        url: `/project/ticket/all-sub-tickets`,
        errors: {
            403: `Forbidden: Token missing or invalid.`,
            404: `Parent ticket not found.`,
            500: `Internal server error.`,
        },
    });

}
}