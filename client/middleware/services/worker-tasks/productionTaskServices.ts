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
  

  public static getSkuRemarks(
    skuId: number, 
    ticketId?: number
  ): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/sku-remarks/${skuId}`,
      query: {
        ticket_id: ticketId,
      },
      errors: {
        403: `Forbidden`,
        404: `SKU not found`,
        500: `Internal Server Error`,
      },
    });
  }

  /**
   * Post a new remark for an SKU.
   * If ticket_id is null, the remark is treated as "General".
   */
  public static postSkuRemark(
    skuId: number, 
    data: { remark: string; ticket_id?: number | null }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/worker/productionTask/sku-remarks/${skuId}`,
      body: data,
      errors: {
        400: `Bad Request - Remark cannot be empty`,
        403: `Forbidden`,
        404: `SKU or Ticket not found`,
        500: `Internal Server Error`,
      },
    });
  }
  public static postWorkerRemark(taskId: number, remark: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/worker/productionTask/worker/add-task-remark/${taskId}`,
        body: { remark },
        errors: {
            400: `Remark is empty`,
            404: `Task not found`,
            500: `Server Error`,
        },
    });
}
/**
 * Fetches detailed allocation history for an SKU to show on hover/popover
 */
public static getSkuAllocationDetails(skuId: number): CancelablePromise<any[]> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/productionTask/sku-allocation-details/${skuId}`,
        errors: {
            403: `Forbidden`,
            404: `SKU not found`,
            500: `Internal Server Error`,
        },
    });
}
public static getKarigarReport(workerId?: number, date?: string): CancelablePromise<any[]> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/productionTask/admin/karigar-productivity-report`,
        query: {
            worker_id: workerId,
            date: date
        },
        errors: {
            403: `Access Denied`,
            500: `Internal Server Error`,
        },
    });
}

/**
 * Fetches the 3-batch summary for the Big TV Dashboard
 * @returns CancelablePromise<any>
 */
public static getTvProductionSummary(): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: "/worker/productionTask/tv-production-summary",
        errors: {
            500: `Internal Server Error`,
        },
    });
}

}