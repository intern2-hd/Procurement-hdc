import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class TransferServices {
  public static listTransfers(status?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/transfer/list",
      query: {
        status: status,
      },
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  public static getTransferDetails(transferId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/transfer/${transferId}`,
      errors: {
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static createTransfer(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/transfer/create",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  public static addTickets(transferId: number, ticketIds: number[]): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/transfer/${transferId}/add-tickets`,
      body: { ticket_ids: ticketIds },
      errors: {
        400: `Bad Request.`,
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static saveDraft(transferId: number, skus: any[], ticketsFinal: Record<string, boolean>): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/transfer/${transferId}/save-draft`,
      body: { skus, tickets_final: ticketsFinal },
      errors: {
        400: `Bad Request.`,
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static sendTransfer(transferId: number, skus: any[], ticketsFinal: Record<string, boolean>): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/transfer/${transferId}/send`,
      body: { skus, tickets_final: ticketsFinal },
      errors: {
        400: `Bad Request.`,
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static sendPendingMail(transferId: number, pendingTasks: any[]): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/transfer/${transferId}/send-pending-mail`,
      body: { pending_tasks: pendingTasks },
      errors: {
        400: `Bad Request.`,
        500: `Internal server error.`,
      },
    });
  }

  public static receiveTransfer(transferId: number, skus: any[], vinculumBatchId?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/transfer/${transferId}/receive`,
      body: { skus, vinculum_batch_id: vinculumBatchId },
      errors: {
        400: `Bad Request.`,
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static updateVinculumBatch(transferId: number, vinculumBatchId: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/transfer/${transferId}/vinculum-batch`,
      body: { vinculum_batch_id: vinculumBatchId },
      errors: {
        400: `Bad Request.`,
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getAvailableTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/transfer/available-tickets",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  public static removeTicket(transferId: number, ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/transfer/${transferId}/remove-ticket/${ticketId}`,
      errors: {
        400: `Bad Request.`,
        404: `Transfer or ticket not found.`,
        500: `Internal server error.`,
      },
    });
  }

  public static deleteTransfer(transferId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/transfer/${transferId}`,
      errors: {
        400: `Bad Request.`,
        404: `Transfer not found.`,
        500: `Internal server error.`,
      },
    });
  }
}
