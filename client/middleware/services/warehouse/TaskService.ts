import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class TaskService {
  public static getPendingSkus(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/pending-skus",
    });
  }

  public static getAvailableWorkers(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/available-workers",
    });
  }

  public static getTasks(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/",
    });
  }

  public static createTask(data: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/",
      body: data,
    });
  }

  public static updateTaskQty(taskId: number, completedQty: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/update-qty`,
      body: { completed_qty: completedQty },
    });
  }

  public static sendToApprove(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/send-to-approve`,
    });
  }

  public static approveTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/approve`,
    });
  }

  public static rejectTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/reject`,
    });
  }
}
