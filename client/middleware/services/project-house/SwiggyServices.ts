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
}