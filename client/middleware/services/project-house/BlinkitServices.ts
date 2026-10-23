import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import {BlinkitFileExportType,BlinkitFileItemExportType} from "@/middleware/models/project-house/Blinkit_Bifurcation";

import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";


export class BlinkitServices {
public static uploadBlinkitFile(
    ticket_id: string,
    file: File
): CancelablePromise<BlinkitFileExportType> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/upload/${ticket_id}`,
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


    public static getBlinkitFile(ticketId:string):CancelablePromise<BlinkitFileExportType>{
        return __request(OpenAPI,{
            method:"GET",
            url:`/project/blinkit/get/${ticketId}`,
            errors:{
                500:"Interval Server Error",
                400:"Bad request"

            }


        })
    }

    public static uploadBlinkitPDF(
        file_id:string,
        pdf:File
    ): CancelablePromise<BlinkitFileItemExportType> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/blinkit/upload-pdf/${file_id}`,
            formData: {
                file: pdf, // ✅ MUST match backend "file"  
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "Details not found for this order number",
                400: "Bad Request",
            },
        });
    }

    public static checkMrp(
        file_id: string | number
    ): CancelablePromise<{
        has_mismatch: boolean;
        total_items: number;
        mismatches: Array<{
            item_code: string;
            sku: string;
            product_name: string;
            ro_mrp: number;
            vinculum_mrp: number | null;
            diff: number | null;
            reason: string;
        }>;
        db_synced_count: number;
        message: string;
    }> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/blinkit/check-mrp/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "File ID not found",
            },
        });
    }

    public static generateBlinkitExcel(
    file_id: string
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/generate-excel/${file_id}`,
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
        url: `/project/blinkit/generated-excel/${file_id}`,
        errors: {
            404: "Invalid file_id",
            400: "Excel not generated",
            500: "Internal Server Error",
        },
    });
}

public static uploadVinculumInvoice(
  file_id: number,
  file: File
): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "POST",
    url: `/project/blinkit/vinculum/process/${file_id}`,
    formData: {
      file,
    },
    mediaType: "multipart/form-data",
    errors: {
      400: "Invalid PDF",
      404: "Blinkit file not found",
      500: "Internal Server Error",
    },
  });
}


public static compareVinculumWithBlinkit(
  file_id: number
): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "POST",
    url: `/project/blinkit/vinculum/compare/${file_id}`,
    errors: {
      404: "Data not found",
      500: "Internal Server Error",
    },
  });
}

public static getVinculumComparison(
  file_id: number
): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/project/blinkit/vinculum/compare/${file_id}`,
    errors: {
      404: "Comparison not found",
      500: "Internal Server Error",
    },
  });
}



public static uploadEwayBill(
        file_id:string,
        pdf:File
    ): CancelablePromise<BlinkitFileItemExportType> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/blinkit/upload-ewaybill/${file_id}`,
            formData: {
                file: pdf, // ✅ MUST match backend "file"  
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "Details not found for this order number",
                400: "Bad Request",
            },
        });
    }


public static getEwayBillComparison(
  file_id: number
): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/project/blinkit/ewaybill/compare/${file_id}`,
    errors: {
      404: `Not found ${file_id}`,
      500: "Internal server error",
    },
  });
}

public static approveBlinkitDispatch(
    file_id: number,
    force_approve: boolean = false,
    remarks: string = "",
    delay_remark: string = ""
): CancelablePromise<{ status: string; message: string; details?: string[] }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/approve-dispatch/${file_id}`,
        body: {
            force_approve: force_approve,
            remarks: remarks,
            delay_remark
        },
        errors: {
            400: "Critical Mismatches Found",
            404: "Record Not Found",
            500: "Internal Server Error",
        },
    });
}

public static saveRemainingQtyRemark(file_id: number, remark: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/blinkit-remaining-qty-remark/${file_id}`,
        body: { remark },
    });
}



public static addCourierCharges(
    file_id: number,
    courier_charges: number
): CancelablePromise<{ message: string; security_otp: string }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/add-courier-charges/${file_id}`,
        body: {
            courier_charges: courier_charges,
        },
        errors: {
            400: "Courier charges required or Ticket not approved",
            404: "Record Not Found",
            500: "Internal Server Error",
        },
    });
}

public static getReadyForSecurity(): CancelablePromise<{ data: any[] }> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/blinkit/ready-for-security`,
        errors: {
            500: "Internal Server Error",
        },
    });
}

public static verifySecurityOtp(
    file_id: number,
    otp: string
): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/verify-otp/${file_id}`,
        body: {
            otp: otp,
        },
        errors: {
            400: "Invalid OTP",
            404: "Record Not Found",
            500: "Internal Server Error",
        },
    });
}


public static getCartons(ticket_id: number): CancelablePromise<{ data: any[] }> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/blinkit/cartons/${ticket_id}`,
        errors: {
            500: "Internal Server Error",
        },
    });
}

public static createCarton(ticket_id: number, items: any[]): CancelablePromise<{ message: string, barcode: string, carton_id: number }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/blinkit/cartons/${ticket_id}`,
        body: { items },
        errors: {
            400: "Bad Request",
            500: "Internal Server Error",
        },
    });
}

public static scanCarton(ticket_id: number, barcode: string): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/carton/scan/${ticket_id}`,
        body: { barcode },
        errors: {
            400: "Already scanned",
            404: "Invalid barcode",
            500: "Internal Server Error",
        },
    });
}

}