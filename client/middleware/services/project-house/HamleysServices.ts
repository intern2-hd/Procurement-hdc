import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";


export class HamleysServices{


    public static uploadHamleysFile(
        ticket_id: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/hamleys/upload-hamleys/${ticket_id}`,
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


    public static getHamleysFile(ticketId:string):CancelablePromise<any>{
            return __request(OpenAPI,{
                method:"GET",
                url:`/project/hamleys/get-hamleys-data/${ticketId}`,
                errors:{
                    500:"Interval Server Error",
                    400:"Bad request"
    
                }
    
    
            })
        }
    
    public static generateHamleysExcel(
    file_id: string
): CancelablePromise<{
    message: string;
    excel_url: string;
}> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/hamleys/generate-hamleys-excel/${file_id}`,
        errors: {
            500: "Internal Server Error",
            404: "File ID not found",
            400: "No items found to generate Excel",
        },
    });
}   


}