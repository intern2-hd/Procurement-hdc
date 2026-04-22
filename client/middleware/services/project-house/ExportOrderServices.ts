import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class ExportOrderServices {
    public static uploadExportOrderFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/exportOrder/upload/${ticket_id}`,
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

    // NEW PUT API METHOD
    public static updateExportOrderFile(
        file_id: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "PUT",
            url: `/project/exportOrder/update/${file_id}`,
            formData: {
                file: file,
            },
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "File not found",
                400: "Bad Request",
            },
        });
    }

    public static getExportFileInfo(
        ticketId: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/exportOrder/get-file-info/${ticketId}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad request",
            },
        });
    }

    public static generateExportExcel(
        file_id: string
    ): CancelablePromise<{
        message: string;
        excel_url: string;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/exportOrder/generate-excel/${file_id}`,
            errors: {
                500: "Internal Server Error",
                404: "File ID not found",
                400: "No items found to generate Excel",
            },
        });
    }
}