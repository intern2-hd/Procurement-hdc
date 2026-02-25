import { ProductionTask } from "@/middleware/models/workerHouse/ProductionTaskBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class ProductionTaskServices {
  public static createProductionTask(taskData: {
    worker_id: number;
    tasks: {
      ticket_id?: number;
      sku_id: number;
      qty: number;
    }[];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/worker/productionTask/task-created`,
      body: taskData,
      errors: {
        400: `Bad Request`,
        403: `Forbidden`,
        500: `Internal Server Error`,
      },
    });
  }

  public static getMyProductionTasks(): CancelablePromise<ProductionTask[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/my-tasks`,
      errors: {
        403: `Forbidden`,
        500: `Internal Server Error`,
      },
    });
  }
  public static updateTaskStatus(taskId: number, status: "in_progress" | "completed"): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
        url: `/worker/productionTask/update-status/${taskId}`,
        body: { status },
        errors: {
            400: `Bad Request`,


            403: `Forbidden`,
            404: `Task not found`,
            500: `Internal Server Error`,
        },
    });
  }
  public static getAdminProductionTasks(): CancelablePromise<ProductionTask[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/admin/all-tasks`,
      errors: {
        403: `Forbidden`,
        500: `Internal Server Error`,
      },
    });
  }
  
}