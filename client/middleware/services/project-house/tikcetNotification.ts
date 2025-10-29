import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { TicketNotification } from "@/middleware/models/project-house/TicketNotification";

export class TicketNotificationServices {

    public static getNotificationsForUser(): CancelablePromise<TicketNotification[]> {
        return __request(OpenAPI, {
            method: 'GET',
            url: `/project/ticket-notification/notification`,
            errors: {
                403: `Forbidden: Token missing or invalid.`,
                500: `Internal server error.`,
            },
        });
    }

    public static markNotificationAsRead(notificationId: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'PATCH',
            url: `/project/ticket-notification/mark-as-read/${notificationId}`,
        });
    }

    // ✅ Mark all notifications as read
    public static markAllNotificationsAsRead(): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'PATCH',
            url: `/project/ticket-notification/mark-all-as-read`,
        });
    }
}