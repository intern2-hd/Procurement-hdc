import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class ManufacturingPlanService {
    /**
     * Create a new manufacturing plan with batch logic applied.
     * @param data Object containing plan_name, month, year, and items list
     */
    public static createPlan(data: {
        plan_name: string;
        plan_month: number;
        plan_year: number;
        items: Array<{ sku_id: number; qty: number; remark?: string }>;
    }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/create-plan",
            body: data,
            errors: {
                400: "Bad Request",
                500: "Internal Server Error",
            },
        });
    }

    /**
     * Get a list of all manufacturing plans (Fast List).
     */
    public static listPlans(): CancelablePromise<Array<any>> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/list-plans",
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    /**
     * Get details of a specific plan including SKU-wise batch adjustment.
     * @param id The Plan ID
     */
    public static getPlanDetails(id: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/get-plan-details",
            query: { id: id },
            errors: {
                404: "Plan Not Found",
                500: "Internal Server Error",
            },
        });
    }

   /**
   * Direct Excel Download (No Auth)
   * @param id The Manufacturing Plan ID
   */
  public static async downloadPlanExcel(id: number): Promise<void> {
    const url = `${OpenAPI.BASE}/worker/manufacturing-plan/export-plan-excel?id=${id}`;

    // 1. Use standard fetch without Auth token
    const response = await fetch(url, {
      method: 'GET'
    });

    if (!response.ok) {
      throw new Error("Failed to download the Manufacturing Plan Excel.");
    }

    // 2. Get the response as a Blob
    const blob = await response.blob();

    // 3. Create a temporary download link
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    
    // Dynamic filename based on ID
    link.download = `MFG_Plan_${id}_${new Date().toISOString().split('T')[0]}.xlsx`;
    
    // 4. Trigger the download and cleanup
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    window.URL.revokeObjectURL(downloadUrl);
  }

public static updatePlanItems(
    planId: number, 
    data: { items: Array<{ item_id: number; raw_qty: number; remark?: string }> }
): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "PUT",
        // FIXED: Added backtick and closed the string correctly
        url: `/worker/manufacturing-plan/update-plan-items/${planId}`, 
        body: data, // No need to spread if the backend expects { items: [...] }
        errors: {
            400: "Bad Request",
            404: "Plan or Item Not Found",
            500: "Internal Server Error",
        },
    });
}
  
}