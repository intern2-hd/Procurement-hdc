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
  public static updateTaskStatus(
    taskId: number,
    status: "in_progress" | "paused" | "completed",
    remarks?: string
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/productionTask/update-status/${taskId}`,
      body: { status, remarks },
      errors: {
        400: `Bad Request`,
        403: `Forbidden`,
        404: `Task not found`,
        500: `Internal Server Error`,
      },
    });
  }
  public static getAdminProductionTasks(location?: string): CancelablePromise<ProductionTask[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/admin/all-tasks`,
      query: { location },
      errors: {
        403: `Forbidden`,
        500: `Internal Server Error`,
      },
    });
  }
  public static getAdminCompletedTasks(location?: string): CancelablePromise<ProductionTask[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/admin/completed-tasks`,
      query: { location },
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

public static getTvProductionSummary(): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/productionTask/tv-production-summary`,
        errors: {
            403: `Forbidden`, 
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
/**
   * Direct Excel Download (Bypasses JSON parsing to prevent corruption)
   */
  public static async downloadExcelReport(startDate: string, endDate: string): Promise<void> {
    const url = `${OpenAPI.BASE}/worker/productionTask/admin/export-productivity-excel?start_date=${startDate}&end_date=${endDate}`;

    // 1. Use standard fetch to get the raw blob
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Failed to download the Excel report.");
    }

    // 2. Get the response as a Blob (Binary Large Object)
    const blob = await response.blob();

    // 3. Create a temporary download link in the browser
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = `Productivity_Report_${startDate}_to_${endDate}.xlsx`;
    
    // 4. Trigger the download and cleanup
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(downloadUrl);
  }

  /**
 * Compares worker efficiency for a specific SKU and quantity.
 * Helps in deciding which worker is best suited for a task based on historical performance.
 */
/**
 * Fetches the efficiency benchmark (per 1 unit) for all workers for a specific SKU.
 */
public static getSkuEfficiencyBenchmark(skuId: number): CancelablePromise<{
    status: string;
    sku_id: number;
    benchmark_qty: number;
    best_option: {
        worker: string;
        seconds_per_unit: number;
        formatted_time_per_unit: string;
        units_per_hour: number;
    } | null;
    rankings: Array<{
        worker: string;
        seconds_per_unit: number;
        formatted_time_per_unit: string;
        units_per_hour: number;
    }>;
}> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/productionTask/sku-efficiency-benchmark/${skuId}`,
        errors: {
            403: `Forbidden`,
            404: `SKU not found`,
            500: `Internal Server Error`,
        },
    });
}

public static getAllSkuAnalaytics(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/productionTask/sku-completion-analysis`,
        errors: { 
              403: `Forbidden`,
              500: `Internal Server Error`,
              
        }
      })
    };

    /**
 * Admin: Update task details (Quantity or Status)
 */
public static adminUpdateTask(taskId: number, data: { 
    status?: string; 
    assigned_qty?: number; 
    completed_qty?: number 
}): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "PATCH",
        url: `/worker/productionTask/admin/manage-task/${taskId}`,
        body: data,
    });
}

/**
 * Admin: Completely remove a task and its session history
 */
public static adminDeleteTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "DELETE",
        url: `/worker/productionTask/admin/manage-task/${taskId}`,
    });
}


public static getProductionSummary(range: string = 'week', location?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/productionTask/admin/production-summary`,
        // 🚀 Add this query block
        query: {
            'range': range,
            'location': location,
        },
        errors: {
            403: `Forbidden`, 
            500: `Internal Server Error`,
        },
    });
}

public static updateTaskProgressQty(
    taskId: number,
    progress_qty: number
): CancelablePromise<any> {

    return __request(OpenAPI, {
        method: "PATCH",

        url: `/worker/productionTask/worker/update-progress-qty/${taskId}`,

        body: {
            progress_qty,
        },

        errors: {
            400: `Invalid quantity`,
            404: `Task not found`,
            500: `Server Error`,
        },
    });
}

  public static getWorkerDashboard(
    workerId: number,
    fromDate: string,
    toDate: string
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/worker-dashboard`,
      query: {
        worker_id: workerId,
        from_date: fromDate,
        to_date: toDate,
      },
      errors: {
        400: `Bad Request`,
        404: `Worker not found`,
        500: `Internal Server Error`,
      },
    });
  }


  public static getWorkerPerformanceSummary(
    fromDate: string,
    toDate: string,
    location?: string
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/worker/productionTask/worker-performance-summary`,
      query: {
        from_date: fromDate,
        to_date: toDate,
        location: location,
      },
      errors: {
        400: `Bad Request`,
        500: `Internal Server Error`,
      },
    });
  }

  /**
   * Get list of available production workers for assignment/replacement.
   */
  public static getWorkerList(location?: string): CancelablePromise<Array<{
    id: number;
    name: string;
    email: string;
    phone_number: string;
    department: string | null;
    location: string;
  }>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/user/worker-list`,
      query: { location },
      errors: {
        403: `Forbidden`,
        500: `Internal Server Error`,
      },
    });
  }

  /**
   * Admin: Replace the worker for a task.
   * - If no progress (assigned, 0 qty): swaps worker in place.
   * - If started: flags old task as replaced, creates new task with remaining qty.
   */
  public static replaceWorker(taskId: number, new_worker_id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/worker/productionTask/admin/replace-worker/${taskId}`,
      body: { new_worker_id },
      errors: {
        400: `Bad Request`,
        404: `Task or worker not found`,
        500: `Internal Server Error`,
      },
    });
  }

  /**
   * Admin: Convert a normal task to sequential or add sequential worker steps to an existing sequential flow.
   * Uses same mfg_link_id for all newly created worker tasks.
   */
  public static convertToSequential(taskId: number, workerIds: number[]): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/worker/productionTask/admin/convert-to-sequential/${taskId}`,
      body: { worker_ids: workerIds },
      errors: {
        400: `Bad Request`,
        404: `Task not found`,
        500: `Internal Server Error`,
      },
    });
  }

}




