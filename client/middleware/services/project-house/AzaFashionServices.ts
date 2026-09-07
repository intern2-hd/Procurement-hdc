import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class AzaFashionServices {
    public static uploadAzaFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/aza-fashion/upload/${ticket_id}`,
            formData: {
                file: file,
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                400: "Bad Request",
            },
        });
    }

    public static getAzaFile(ticketId: string): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/aza-fashion/get/${ticketId}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad request",
            },
        });
    }

    public static approveAzaDispatch(
        file_id: number,
        awb_no: string,
        remarks: string = ""
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/aza-fashion/approve/${file_id}`,
            body: { awb_no, remarks },
            errors: {
                400: "Bad Request",
                404: "File not found",
                500: "Internal Server Error",
            },
        });
    }

    public static generateAzaExcel(
        file_id: number
    ): CancelablePromise<{
        message: string;
        excel_url: string;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/aza-fashion/generate-excel/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "File ID not found",
                400: "No items found to generate Excel",
            },
        });
    }

    public static downloadAzaExcel(file_id: number): CancelablePromise<Blob> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/aza-fashion/download-excel/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "Excel not found",
            },
        });
    }
}
