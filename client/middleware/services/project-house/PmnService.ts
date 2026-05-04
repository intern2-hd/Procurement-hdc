import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";



export class PmnFileServices{
    public static uploadPmnFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/pmn/upload/${ticket_id}`,
            formData: {
                file: file, // ✅ MUST match backend "file"
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "Details not found for this order number",
                400: "Bad Request",
            },
        });
    }
    
    
        public static getPmnFile(ticketId:string):CancelablePromise<any>{
            return __request(OpenAPI,{
                method:"GET",
                url:`/project/pmn/get/${ticketId}`,
                errors:{
                    500:"Interval Server Error",
                    400:"Bad request"
    
                }
    
    
            })
        }

         public static generatePmnExcel(
    file_id: string
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/pmn/generate-excel/${file_id}`,
        errors: {
            500: "Internal Server Error",
            404: "File ID not found",
            400: "No items found to generate Excel",
        },
    });
}

public static getGeneratedExcel(
    file_id: string
): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/pmn/generated-excel/${file_id}`,
        errors: {
            404: "Invalid file_id",
            400: "Excel not generated",
            500: "Internal Server Error",
        },
    });
}

public static bulkUpdateCogs(
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/pmn/bulk-update-cogs`, // Adjust this URL to match your Flask blueprint
            formData: {
                file: file, 
            },
            mediaType: "multipart/form-data",
            errors: {
                400: "Invalid file or missing columns (sku/cogs)",
                401: "Unauthorized - Please login again",
                403: "Forbidden - You do not have permission to update COGS",
                500: "Internal Server Error during bulk update",
            },
        });
    }

    /**
     * Optional: Get a template for the COGS update
     * Useful for the user to download before they upload
     */
    public static downloadCogsTemplate(): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/pmn/cogs-update`,
            errors: {
                500: "Failed to download template",
            },
        });
    }

  public static generateCustomizationExcel(
    file_id: string
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/pmn/generate-customization-excel/${file_id}`,
        errors: {
            500: "Internal Server Error",
            404: "File ID not found",
            400: "No items found to generate Excel",
        },
    });
}

public static getCustomizationDetails(
    file_id: string
): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/pmn/get-customization/${file_id}`,
        errors: {
            404: "Invalid file_id",
            400: "Excel not generated",
            500: "Internal Server Error",
        },
    });
}

public static approvePmnByTicket(ticket_id:string):CancelablePromise<any>{
    return __request(OpenAPI,{
        method:"POST",
        url:`/project/pmn/approve-by-ticket/${ticket_id}`,
        errors:{
            500:"Internal Server Error",
            404:"Ticket not found",
            400:"Bad Request"
        }
    })
}
}