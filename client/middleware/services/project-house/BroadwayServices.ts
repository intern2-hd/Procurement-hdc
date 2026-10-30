import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class BroadwayServices {
    public static uploadBroadwayFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/upload-broadway/${ticket_id}`,
            formData: {
                file: file,
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "Details not found for this order number",
                400: "Bad Request",
            },
        });
    }

    public static getBroadwayFile(ticketId: string): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/broadway/get-broadway-data/${ticketId}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad request"
            }
        });
    }

    public static getEwayBillComparison(
        file_id: number
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/broadway/ewaybill/compare/${file_id}`,
            errors: {
                404: "Comparison not found",
                500: "Internal Server Error",
            },
        });
    }

    public static approveBroadwayDispatch(
        file_id: number,
        force_approve: boolean,
        remarks: string,
        delay_remark: string,
        is_courier_charge_available: boolean | null,
        courier_charges: number | null
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/approve-dispatch/${file_id}`,
            body: {
                force_approve,
                remarks,
                delay_remark,
                is_courier_charge_available,
                courier_charges
            },
            errors: {
                400: "Bad Request",
                404: "File not found",
                500: "Internal Server Error",
            },
        });
    }

    public static saveRemainingQtyRemark(file_id: number, remark: string): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/broadway-remaining-qty-remark/${file_id}`,
            body: { remark },
        });
    }

    public static generateBroadwayExcel(
        file_id: string
    ): CancelablePromise<{
        message: string;
        excel_url: string;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/generate-broadway-excel/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "File ID not found",
                400: "No items found to generate Excel",
            },
        });
    }

    public static downloadBroadwayExcel(file_id: number): CancelablePromise<Blob> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/broadway/download-broadway-excel/${file_id}`,

            errors: {
                500: "Internal Server Error",
                404: "Excel not found",
            },
        });
    }



    public static uploadBroadwayVinculum(
        file_id: number,
        file: File
    ): CancelablePromise<{
        message: string;
        vinculum_url: string;
        comparison: Record<string, { po: any; vinculum: any; match: boolean }>;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/upload-vinculum/${file_id}`,
            formData: { file },
            mediaType: "multipart/form-data",
            errors: {
                400: "Invalid PDF",
                404: "File not found",
                500: "Internal Server Error",
            },
        });
    }

    public static uploadBroadwayEwayBill(
        file_id: number,
        file: File
    ): CancelablePromise<{
        message: string;
        eway_url: string;
        comparison: Record<string, { po: any; eway: any; match: boolean }>;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/upload-ewaybill/${file_id}`,
            formData: { file },
            mediaType: "multipart/form-data",
            errors: {
                400: "Invalid PDF",
                404: "File not found",
                500: "Internal Server Error",
            },
        });
    }

    public static getReadyForSecurity(): CancelablePromise<{ data: any[] }> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/broadway/ready-for-security`,
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static reprocessBroadwayFile(file_id: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/reprocess-broadway/${file_id}`,
            errors: {
                404: "File not found",
                500: "Internal Server Error",
            },
        });
    }

    public static reprocessBroadwayTicket(ticket_id: string | number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/broadway/reprocess-broadway-ticket/${ticket_id}`,
            errors: {
                404: "Ticket not found",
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
            url: `/project/broadway/verify-otp/${file_id}`,
            body: { otp },
            errors: {
                400: "Invalid OTP",
                404: "Record Not Found",
                500: "Internal Server Error",
            },
        });
    }
}

