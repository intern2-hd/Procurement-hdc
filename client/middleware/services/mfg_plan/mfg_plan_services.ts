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
        location?: string;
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

    public static bulkAutoTransfer(linkIds: number[]): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/worker/manufacturing-plan/bulk-auto-transfer`,
            body: { link_ids: linkIds },
            errors: {
                400: "Bad Request",
                404: "Not Found",
                500: "Internal Server Error",
            },
        });
    }
    

    /**
     * Get a list of all manufacturing plans (Fast List).
     */
    public static listPlans(location?: string, sku?: string): CancelablePromise<Array<any>> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/list-plans",
            query: { location, sku },
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static listActivePlans(location?: string, sku?: string): CancelablePromise<Array<any>> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/list-active-plans",
            query: { location, sku },
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static listClosedPlans(location?: string, sku?: string): CancelablePromise<Array<any>> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/list-closed-plans",
            query: { location, sku },
            errors: {
                500: "Internal Server Error",
            },
        });
    }


    public static listOpenPlans(location?: string): CancelablePromise<Array<any>> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/list-open-plans",
            query: { location },
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static updatePlanPriority(planId: number, isPriority?: boolean): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "PATCH",
            url: `/worker/manufacturing-plan/update-priority/${planId}`,
            body: isPriority !== undefined ? { is_priority: isPriority } : {},
            errors: {
                404: "Plan Not Found",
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
     * Get BOM status for a specific parent SKU inside a plan.
     * @param planId The Plan ID
     * @param skuId The Parent SKU ID
     */
    public static getBomStatus(planId: number, skuId: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/get-bom-status",
            query: { plan_id: planId, sku_id: skuId },
            errors: {
                400: "Bad Request",
                500: "Internal Server Error",
            },
        });
    }

    /**
     * Send email notification about shortage (lock) issues
     */
    public static sendShortageMail(data: { plan_id: number; plan_name: string; violations: any[] }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/send-shortage-email",
            body: data,
            errors: {
                400: "Bad Request",
                500: "Internal Server Error",
            },
        });
    }

    /**
     * Adjust Available Stock for a Product / SKU.
     * Restricted to Role 7 (Dev) or User IDs 11, 16 & 466.
     */
    public static adjustStock(data: {
        sku_id: number;
        new_stock: number;
        remarks?: string;
        plan_id?: number;
        action_source?: string;
    }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/adjust-stock",
            body: data,
            errors: {
                400: "Bad Request - Invalid Stock",
                403: "Unauthorized - Role 7 or User 11/16/466 required",
                404: "Product Not Found",
                500: "Internal Server Error",
            },
        });
    }

    /**
     * Get paginated Stock Adjustment History audit log.
     */
    public static getStockAdjustmentHistory(params?: {
        sku_id?: number;
        sku?: string;
        plan_id?: number;
        updated_by?: number;
        search?: string;
        page?: number;
        limit?: number;
    }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/stock-adjustment-history",
            query: params,
        });
    }

    /**
     * Get aggregated Stock Adjustment stats per SKU for dashboard.
     */
    public static getStockAdjustmentSummary(params?: {
        search?: string;
        limit?: number;
    }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/stock-adjustment-summary",
            query: params,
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
    data: {
        items: Array<
            | { item_id: number; raw_qty: number; remark?: string }
            | { sku_id: number; qty: number; ticket_id?: number; remark?: string }
        >;
    }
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

/**
     * Upload MRA Excel file for a specific plan.
     * Links file to OneDrive and parses rows into the database.
     * @param planId The ID of the manufacturing plan
     * @param file The Excel file object from the input
     */
    public static uploadMraExcel(planId: number, file: File): CancelablePromise<any> {
        const formData = new FormData();
        formData.append("file", file);

        return __request(OpenAPI, {
            method: "POST",
            url: `/worker/manufacturing-plan/upload-mra/${planId}`,
            formData: { file },
            errors: {
                400: "Invalid File Format",
                404: "Manufacturing Plan Not Found",
                500: "Internal Server Error during Excel Parsing",
            },
        });
    }

    /**
     * Fetch the imported MRA requirements for a specific plan.
     * @param planId The ID of the manufacturing plan
     */
    public static getMraDetails(planId: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/worker/manufacturing-plan/get-mra-details/${planId}`,
            errors: {
                404: "MRA Data Not Found",
                500: "Internal Server Error",
            },
        });
    }


    /**
     * Create a Daily Production Batch from a Monthly Plan SKU.
     * This triggers the Raw Material requirement snapshots for the Allocator.
     */
    public static createDailyBatch(data: {
        plan_id: number;
        daily_plan_name?: string;
        batch_type?: string;
        items: Array<{ sku_id: number; batch_qty: number; is_sfg?: boolean }>;
    }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/create-daily-production-batch",
            body: data,
            errors: {
                400: "Invalid Quantity or Missing Data",
                404: "Plan or SKU Not Found",
                // NOTE: 409 is intentionally NOT listed here — we handle SFG_BATCH_LOCK
                // via the generic !result.ok path which preserves error.body (full JSON payload).
                500: "Internal Server Error",
            },
        });
    }


     public static DailyBatchList(location?: string): CancelablePromise<Array<any>> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/list-production-dispatches",
            query: { location },
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    /**
 * Fetches the hierarchical material requirements for a specific batch.
 * Includes Parent FG info and Component MRA levels/groups.
 */
public static getBatchMaterialDetails(batchId: number): CancelablePromise<{
    batch_info: {
        id: number;
        parent_sku: string;
        parent_name: string;
        parent_image: string;
        target_qty: number;
        status: string;
    };
    components: Array<{
        note_id: number;
        sku: string;
        name: string;   
        image: string;
        level: string;
        group: string;
        required_qty: number;
        issued_qty: number;
        returned_qty: number;
        uom: string;
    }>;
}> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/get-batch-issue-notes/${batchId}`,
        errors: {
            404: "Batch or material data not found",
            500: "Internal Server Error",
        },
    });
}


// --- LEVEL 2 & 3: DRILL DOWN ---
/**
 * Fetches the specific SKUs and their nested Raw Material requirements 
 * for a given Dispatch ID.
 */
public static getDispatchDetails(dispatchId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/get-dispatch-details/${dispatchId}`,
        errors: {
            404: "Dispatch folder or manifest data not found",
            500: "Internal Server Error",
        },
    });
}

public static updateMaterialAllocation(payload: {
    manifest_id: number;
    allocations: Array<{
        line_id: number;
        issued_qty?: number;
        returned_qty?: number;
    }>;
}): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: "/worker/manufacturing-plan/update-material-allocation",
        body: payload,
    });
}

public static getPlanBatches(planId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/get-plan-batches/${planId}`,
        errors: {
            404: "Manufacturing Plan or batches not found",
            500: "Internal Server Error",
        },
    });
}

public static getBatchSkusForAllocation(location?: string): CancelablePromise<any> {
    return __request(OpenAPI,{
        method: "GET",
        url: "/worker/manufacturing-plan/get-batch-skus-for-allocation",
        query: { location },
        errors: {
            500: "Internal Server Error",
            404: "No batch SKUs found for allocation",
            
        },


    })


}

/**
 * 🚀 SCAN & ISSUE SERVICE
 * Triggers when Prahlad scans a barcode to link a raw material 
 * to a specific SKU in a Daily Batch.
 */
public static scanAndIssueMaterial(barcode: string, manifestId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: "/worker/manufacturing-plan/scan-and-issue-material",
        body: {
            barcode: barcode,
            manifest_id: manifestId
        },
        errors: {
            400: "Barcode and Manifest ID are required",
            404: "Material or SKU Batch not found",
            500: "Internal Server Error",
        },
    });
}

    public static getMfgPlanLedger(location?: string): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/ledgers", // 👈 Make sure to create this backend route
            query: { location },
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static getMfgPlanCompletedLedger(location?: string): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/ledgers/completed",
            query: { location },
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static getSfgWorkflowLedger(): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/ledgers/sfg",
            errors: {
                500: "Internal Server Error",
            },
        });
    }

public static updateManifestStatus(manifestId: number, status: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: "/worker/manufacturing-plan/update-manifest-status",
        body: { manifest_id: manifestId, status: status },
    });
}

public static forceComplete(payload: { id: number, level: 'plan' | 'batch' | 'manifest' | 'link' }): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "PUT",
        url: "/worker/manufacturing-plan/force-complete-production",
        body: payload,
    });
}

/**
     * Fetch combined BOM Template and Scanned Pool for classification.
     * @param linkId The ID from ManufacturingTicketLink (dashboard row)
     */
    public static getBOMClassificationData(linkId: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/worker/manufacturing-plan/bom-classification-data/${linkId}`,
            errors: {
                404: "Ticket link not found",
                500: "Internal Server Error",
            },
        });
    }

    // middleware/services/product-master/ManufacturingPlanService.ts

/**
 * Final approval for BOM Bifurcation.
 * Updates Master BOM and allocates physical scanned materials.
 * @param linkId The ManufacturingTicketLink ID
 * @param data Object containing hierarchy (WIPs) and direct_materials
 */
public static approveBOMBifurcation(linkId: number, data: {
    hierarchy: any[];
    direct_materials: any[];
}): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/worker/manufacturing-plan/approve-bom-bifurcation/${linkId}`,
        body: data,
        errors: {
            400: "Bad Request - Check payload structure",
            404: "Ticket link not found",
            500: "Internal Server Error",
        },
    });
}

// ManufacturingPlanService.ts

public static approveTallyEntry(linkId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/worker/manufacturing-plan/approve-tally-entry/${linkId}`,
        errors: {
            404: "Ticket link not found",
            500: "Internal Server Error",
        },
    });
}

/**
 * Fetches the actual consumption vs BOM analysis for a specific manifest.
 * Used for Tally Entry verification.
 */
public static getTallyAnalysis(manifestId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/get-tally-analysis/${manifestId}`,
        errors: {
            404: "Manifest not found",
            500: "Internal Server Error",
        },
    });
}

public static submitTallyVoucher(payload: { ledger_id: number; voucher_no: string }): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: "/worker/manufacturing-plan/submit-tally-voucher",
        body: payload,
        errors: {
            400: "Invalid input",
            404: "Record not found",
            500: "Internal Server Error",
        },
    });
}

public static getPreviouslyAddedBom(
    productId: number
): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/previous-approved-bom/${productId}`,
        errors: {
            400: "Invalid Product ID",
            404: "BOM not found",
            500: "Internal Server Error",
        },
    });
}


public static getProductionQcDetails(planId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/production-qc-data/${planId}`,
        errors: {
            404: "Manufacturing Plan not found",
            500: "Internal Server Error",
        },
    });
}

public static CreateProductionQc(payload: any): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: "/worker/manufacturing-plan/create-dispatch-with-qc",
        body: payload,
        errors: {
            400: "Invalid input",
            404: "Record not found",
            500: "Internal Server Error",
        },
    });
}

public static deleteMaterialIssueLine(lineId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "DELETE",
        url: `/worker/manufacturing-plan/delete-material-issue-line/${lineId}`,
        errors: {
            400: "Invalid request",
            404: "Record not found",
            500: "Internal Server Error",
        },
    });
}

public static listRepairTickets(): CancelablePromise<Array<any>> {
    return __request(OpenAPI, {
        method: "GET",
        url: "/worker/manufacturing-plan/list-repair-tickets",
        errors: {
            500: "Internal Server Error",
        },
    });
}

public static getRepairTicketSkus(ticketId: number): CancelablePromise<Array<any>> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/worker/manufacturing-plan/get-repair-ticket-skus/${ticketId}`,
        errors: {
            404: "Ticket not found",
            500: "Internal Server Error",
        },
    });
}

/**
 * Get all dispatches with issued raw materials (issued_qty > 0).
 * Used for the Tally Issue Voucher Dashboard.
 */
public static getTallyIssueDashboard(location?: string): CancelablePromise<Array<any>> {
    return __request(OpenAPI, {
        method: "GET",
        url: "/worker/manufacturing-plan/tally-issue-dashboard",
        query: location ? { location } : undefined,
        errors: {
            500: "Internal Server Error",
        },
    });
}

/**
 * Get dispatches with issued_completed status and returned_qty > 0.
 * Used for the Tally Return Voucher Dashboard.
 */
public static getTallyReturnDashboard(location?: string): CancelablePromise<Array<any>> {
    return __request(OpenAPI, {
        method: "GET",
        url: "/worker/manufacturing-plan/tally-return-dashboard",
        query: location ? { location } : undefined,
        errors: {
            500: "Internal Server Error",
        },
    });
}

/**
 * Save a Tally voucher number to a material issue line (or multiple lines).
 * Returns 409 if the voucher is already saved (duplicate prevention).
 * @param lineIds  The material_issue_line ID(s)
 * @param voucherNo  Tally voucher number string
 * @param voucherType  'issue' | 'return'
 */
public static saveTallyVoucher(
    lineIds: number | number[],
    voucherNo: string,
    voucherType: "issue" | "return"
): CancelablePromise<any> {
    const ids = Array.isArray(lineIds) ? lineIds : [lineIds];
    return __request(OpenAPI, {
        method: "PATCH",
        url: "/worker/manufacturing-plan/save-tally-voucher",
        body: {
            line_ids: ids,
            voucher_no: voucherNo,
            voucher_type: voucherType,
        },
        errors: {
            400: "Bad Request",
            404: "Line Not Found",
            409: "Voucher Already Exists (Duplicate Prevention)",
            500: "Internal Server Error",
        },
    });
}

    public static saveVarianceRemark(payload: { manifest_id: number; remark: string }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/variance-remark",
            body: payload,
            errors: {
                400: "Bad Request",
                404: "Not found",
                500: "Internal Server Error",
            },
        });
    }

    public static resetBatchManifest(payload: { manifest_id: number; reason: string }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/reset-batch",
            body: payload,
            errors: {
                400: "Bad Request",
                404: "Not found",
                500: "Internal Server Error",
            },
        });
    }

    public static removeSkuFromPlan(planId: number, skuId: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "DELETE",
            url: `/worker/manufacturing-plan/remove-sku/${planId}/${skuId}`,
            errors: {
                400: "Bad Request",
                404: "Not found",
                500: "Internal Server Error",
            },
        });
    }

    public static syncBatchBom(payload: { manifest_id?: number; dispatch_id?: number }): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: "/worker/manufacturing-plan/sync-batch-bom",
            body: payload,
            errors: {
                400: "Invalid request",
                404: "Batch or manifest not found",
                500: "Internal Server Error",
            },
        });
    }

    public static getTallyBomVsActualLastDownload(location?: string): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/tally-bom-vs-actual-last-download",
            query: location ? { location } : undefined,
            errors: {
                401: "Unauthorized",
                500: "Internal Server Error",
            },
        });
    }

    public static exportTallyBomVsActualExcel(params: {
        from_date: string;
        to_date: string;
        location?: string;
    }): CancelablePromise<Blob> {
        return __request(OpenAPI, {
            method: "GET",
            url: "/worker/manufacturing-plan/export-tally-bom-vs-actual-excel",
            query: {
                from_date: params.from_date,
                to_date: params.to_date,
                ...(params.location ? { location: params.location } : {}),
            },
            responseType: "blob",
            errors: {
                400: "Invalid date range",
                401: "Unauthorized",
                404: "No Tally-completed records found for the selected date range",
                500: "Internal Server Error",
            },
        } as any);
    }
}