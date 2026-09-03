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

    public static generateExclusiveExcel(
        file_id: string
    ): CancelablePromise<{
        message: string;
        excel_url: string;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/exportOrder/generate-exclusive-excel/${file_id}`,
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

    public static saveCommercialInvoiceDetails(
        file_id: string,
        data: {
            commercial_invoice_number?: string;
            total_packages?: number;
            total_weight?: number;
            csb_type?: string;
            fedex_ewaybill_no?: string;
            exchange_rate?: number;
        }
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/exportOrder/save-commercial-invoice-details/${file_id}`,
            body: data,
            errors: {
                404: "File ID not found",
                500: "Internal Server Error",
            },
        });
    }

    public static generateCommercialInvoicePdf(
        file_id: string,
        data?: {
            commercial_invoice_number?: string;
            total_packages?: number;
            total_weight?: number;
            csb_type?: string;
            fedex_ewaybill_no?: string;
            exchange_rate?: number;
        }
    ): CancelablePromise<{
        message: string;
        pdf_url: string;
    }> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/exportOrder/generate-commercial-invoice-pdf/${file_id}`,
            body: data,
            errors: {
                400: "No items found to generate PDF",
                404: "File ID not found",
                500: "Internal Server Error",
            },
        });
    }

    public static getLiveExchangeRate(
        base_currency: string
    ): CancelablePromise<{
        base: string;
        target: string;
        rate: number;
        is_fallback?: boolean;
    }> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/exportOrder/get-live-exchange-rate/${base_currency}`,
            errors: {
                500: "Internal Server Error",
            },
        });
    }

    public static getCommercialInvoices(
        month?: string,
        channel?: string
    ): CancelablePromise<any[]> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/exportOrder/commercial-invoices`,
            query: { month, channel },
            errors: {
                500: "Internal Server Error",
            },
        });
    }
}