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



}    