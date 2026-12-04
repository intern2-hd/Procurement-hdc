
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

import { AmazonFbaFileExportType,AmazonFbaItemExportType } from "@/middleware/models/project-house/Amazon_Bifurcation";


export class AmazonFbaServices{

    public static uploadAmazonFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<AmazonFbaFileExportType> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/amazon/upload/${ticket_id}`,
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


    public static uploadFbaBoxPdf(
        file_id: string,
        file: File
    ): CancelablePromise<AmazonFbaFileExportType> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/amazon/upload-fba-box-pdf/${file_id}`,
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

    public static uploadAmazonFbaLabelPdf(
        file_id: string,
        file: File
    ): CancelablePromise<AmazonFbaFileExportType> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/amazon/upload-fba-label-pdf/${file_id}`,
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

    public static getAmazonFile(
        ticketId: string | number,
        fileId?: string | number
    ): CancelablePromise<any> {
        const query = fileId ? `?file_id=${fileId}` : "";
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/amazon/get/${ticketId}${query}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad request",
            },
        });
    }

    public static getAllAmazonFiles(
        ticketId: string | number
    ): CancelablePromise<any[]> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/amazon/get-all/${ticketId}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad request",
            },
        });
    }

    public static deleteAmazonFile(
        file_id: string | number
    ): CancelablePromise<{ message: string }> {
        return __request(OpenAPI, {
            method: "DELETE",
            url: `/project/amazon/delete/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "File not found",
                400: "Bad request",
            },
        });
    }


    public static uploadDeliveryChallan(
            file_id:string,
            pdf:File
        ): CancelablePromise<AmazonFbaItemExportType> {
            return __request(OpenAPI, {
                method: "POST",
                url: `/project/amazon/upload-pdf/${file_id}`,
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


         public static generateAmazonExcel(
    file_id: string,
    self_shipment?: boolean
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/amazon/generate-excel/${file_id}`,
        body: self_shipment !== undefined ? { self_shipment } : undefined,
        mediaType: self_shipment !== undefined ? "application/json" : undefined,
        errors: {
            500: "Internal Server Error",
            404: "File ID not found",
            400: "No items found to generate Excel",
        },
    });
}

    public static updateShippingDetails(
        file_id: string,
        payload: {
            ship_address?: string;
            ship_city?: string;
            ship_state?: string;
            ship_pincode?: string;
            gst_no?: string;
        }
    ): CancelablePromise<{ message: string }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/amazon/update-shipping-details/${file_id}`,
            body: payload,
            mediaType: "application/json",
            errors: {
                500: "Internal Server Error",
                404: "File ID not found",
                400: "Invalid shipping details",
            },
        });
    }

    public static deleteGeneratedExcel(
        file_id: string
    ): CancelablePromise<{ message: string }> {
        return __request(OpenAPI, {
            method: "DELETE",
            url: `/project/amazon/delete-generated-excel/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "File ID not found",
            },
        });
    }

public static getGeneratedAmazonExcel(
    file_id: string
): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/amazon/generated-excel/${file_id}`,
        errors: {
            404: "Invalid file_id",
            400: "Excel not generated",
            500: "Internal Server Error",
        },
    });
}

public static closeTicket(
    ticket_id: string
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/amazon/close/${ticket_id}`,
        errors: {
            500: "Internal Server Error",
            404: "File ID not found",
            400: "No items found to generate Excel",
        },
    });
}

public static saveRemainingQtyRemark(file_id: number, remark: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/amazon/amazon-remaining-qty-remark/${file_id}`,
        body: { remark },
    });
}

public static approveAmazonFbaDispatch(
    file_id: number,
    force: boolean = false,
    remarks?: string,
    delayRemark?: string,
    isCourierChargeAvailable?: boolean | null,
    courierCharges?: number | null
): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/amazon/approve-dispatch/${file_id}`,
        body: {
            force,
            remarks,
            delay_remark: delayRemark,
            is_courier_charge_available: isCourierChargeAvailable,
            courier_charges: courierCharges
        },
        errors: {
            400: "Validation Error",
            404: "File Not Found",
            500: "Internal Server Error"
        }
    });
}

public static getReadyForSecurity(): CancelablePromise<{ data: any[] }> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/amazon/ready-for-security`,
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
        url: `/project/amazon/verify-otp/${file_id}`,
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

}