import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";


export class SwiggyServices {

    public static uploadSwiggyFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<any> {

        return __request(OpenAPI, {
            method: "POST",

            url: `/project/swiggy/upload/${ticket_id}`,

            formData: {
                file: file,
            },

            mediaType: "multipart/form-data",

            errors: {
                500: "Internal Server Error",
                404: "Details not found",
                400: "Bad Request",
            },
        });
    }


    public static getSwiggyFiles(
        ticketId: string
    ): CancelablePromise<any> {

        return __request(OpenAPI, {
            method: "GET",

            url: `/project/swiggy/get/${ticketId}`,

            errors: {
                500: "Internal Server Error",
                400: "Bad Request",
            },
        });
    }

    public static getSwiggyFileDetails(fileId:string):CancelablePromise<any>{
        return __request(OpenAPI,{
            method:"GET",
            url:`/project/swiggy/file-details/${fileId}`,
            errors:{
                500:"Internal Server Error",
                400:"Bad Request"
            }
        })
    }

    public static generateSwiggyExcel(
  fileId: string
): CancelablePromise<any> {

  return __request(OpenAPI, {

    method: "POST",

    url: `/project/swiggy/generate-excel/${fileId}`,

    errors: {

      500: "Internal Server Error",

      404: "File not found",

      400: "Bad Request",
    },
  });
}

public static updateSwiggyFile(fileId: string, file: File): CancelablePromise<any> {

    return __request(OpenAPI, {
        method: "PUT",
        url: `/project/swiggy/update-file/${fileId}`,
        formData: {
            file: file
        },
        mediaType: "multipart/form-data",
        errors: {
            500: "Internal Server Error",
            404: "File not found",
            400: "Bad Request"
        }
    });
}

    public static saveRemainingQtyRemark(
        fileId: number,
        remark: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/swiggy/remaining-qty-remark/${fileId}`,
            body: { remark },
            mediaType: "application/json",
            errors: {
                500: "Internal Server Error",
                400: "Bad Request",
            },
        });
    }

public static processSwiggyVinculumInvoice(
        swiggyFileId: string,
        file: File
    ): CancelablePromise<any> {

        return __request(OpenAPI, {
            method: "POST",

            url: `/project/swiggy/vinculum/process/${swiggyFileId}`,

            formData: {
                file: file,
            },

            mediaType: "multipart/form-data",

            errors: {
                500: "Internal Server Error",
                404: "Details not found",
                400: "Bad Request",
            },
        });
    }

    public static updateSwiggyVinculumInvoice(
        swiggyFileId: string,
        file: File
    ): CancelablePromise<any> {

        return __request(OpenAPI, {
            method: "PUT",

            url: `/project/swiggy/vinculum/update/${swiggyFileId}`,

            formData: {
                file: file,
            },

            mediaType: "multipart/form-data",

            errors: {
                500: "Internal Server Error",
                404: "Details not found",
                400: "Bad Request",
            },
        });
    }

    public static getSwiggyVinculumInvoice(
        swiggyFileId: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/swiggy/file-details/${swiggyFileId}`,
            errors: {
                500: "Internal Server Error",
                404: "Not found",
            },
        });
    }

    public static uploadSwiggyEwayBill(
        fileId: string,
        pdf: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/swiggy/upload-ewaybill/${fileId}`,
            formData: {
                file: pdf,
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "File not found",
                400: "Bad Request",
            },
        });
    }

    public static getSwiggyEwayBillComparison(
        fileId: number
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/swiggy/ewaybill/compare/${fileId}`,
            errors: {
                404: "Not found",
                500: "Internal server error",
            },
        });
    }

    public static approveSwiggyDispatch(
        fileId: number,
        force_approve: boolean = false,
        remarks: string = "",
        delay_remark: string = "",
        is_courier_charge_available: boolean | null = null,
        courier_charges: number | null = null
    ): CancelablePromise<{ status: string; message: string; details?: string[], security_otp?: string }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/swiggy/approve-dispatch/${fileId}`,
            body: {
                force_approve,
                remarks,
                delay_remark,
                is_courier_charge_available,
                courier_charges
            },
            errors: {
                400: "Validation Failed",
                404: "Record Not Found",
                500: "Internal Server Error",
            },
        });
    }

    public static getReadyForSecurity(): CancelablePromise<{ data: any[] }> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/swiggy/ready-for-security`,
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static verifySecurityOtp(
        file_id: number,
        otp: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/swiggy/verify-otp/${file_id}`,
            body: {
                otp: otp,
            },
            errors: {
                400: "Invalid OTP",
                404: "File Not Found",
                500: "Internal Server Error",
            },
        });
    }
}