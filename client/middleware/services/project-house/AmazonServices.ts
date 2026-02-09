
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

    public static getAmazonFile(ticketId:string):CancelablePromise<AmazonFbaFileExportType>{
        return __request(OpenAPI,{
            method:"GET",
            url:`/project/amazon/get/${ticketId}`,
            errors:{
                500:"Interval Server Error",
                400:"Bad request"
            }
        })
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
    file_id: string
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/amazon/generate-excel/${file_id}`,
        errors: {
            500: "Internal Server Error",
            404: "File ID not found",
            400: "No items found to generate Excel",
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

}