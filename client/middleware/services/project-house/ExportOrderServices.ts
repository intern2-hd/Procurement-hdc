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

    public static updateExportOrderItems(
        ticketId: number,
        items: { sku_id: number; qty: number; price: number }[],
        courier_charges?: number
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "PUT",
            url: `/project/exportOrder/update-export-items/${ticketId}`,
            body: { items, courier_charges },
            errors: {
                400: "Bad Request",
                404: "Ticket not found",
                500: "Internal Server Error",
            },
        });
    }

    public static getExportOrderItems(
        ticketId: number
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/exportOrder/get-export-items/${ticketId}`,
            errors: {
                404: "Ticket not found",
                500: "Internal Server Error",
            },
        });
    }

    public static generateExportPIPdf(
        file_id: string
    ): CancelablePromise<{
        message: string;
        pdf_url: string;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/exportOrder/generate-pi-pdf/${file_id}`,
            errors: {
                400: "No items found to generate PDF",
                404: "File ID not found",
                500: "Internal Server Error",
            },
        });
    }
}