import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MyntraSjitServices {
    public static uploadMyntraSjitFile(
        ticket_id: string,
        file: File,
        external_order_number?: string
    ): CancelablePromise<any> {
        const formData: Record<string, any> = {
            file: file,
        };
        if (external_order_number) {
            formData.external_order_number = external_order_number;
        }

        return __request(OpenAPI, {
            method: "POST",
            url: `/project/myntra-sjit/upload/${ticket_id}`,
            formData: formData,
            mediaType: "multipart/form-data",
            errors: {
                500: "Internal Server Error",
                404: "Details not found",
                400: "Bad Request",
            },
        });
    }

    public static getMyntraSjitFiles(
        ticketId: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/myntra-sjit/get/${ticketId}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad Request",
            },
        });
    }

    public static getMyntraSjitFileDetails(
        fileId: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/myntra-sjit/file-details/${fileId}`,
            errors: {
                500: "Internal Server Error",
                400: "Bad Request",
            },
        });
    }

    public static updateMyntraSjitFile(
        fileId: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "PUT",
            url: `/project/myntra-sjit/update-file/${fileId}`,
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

    public static generateMyntraSjitExcel(
        fileId: string
    ): CancelablePromise<Blob> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/myntra-sjit/generate-excel/${fileId}`,

            errors: {
                500: "Internal Server Error",
                404: "File not found",
                400: "Bad Request",
            },
        });
    }
    public static updateMyntraSjitMetadata(
        fileId: string,
        data: {
            vinculum_invoice_number?: string;
            packing_instruction_note?: string;
        }
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/myntra-sjit/update-metadata/${fileId}`,
            body: data,
            mediaType: "application/json",
            errors: {
                500: "Internal Server Error",
                404: "File not found",
                400: "Bad Request",
            },
        });
    }

    public static uploadMyntraSjitCartoonLabel(
        fileId: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/myntra-sjit/upload-cartoon-label/${fileId}`,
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

    public static uploadMyntraSjitPackingList(
        fileId: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/myntra-sjit/upload-packing-list/${fileId}`,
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

    public static uploadMyntraSjitVinculumFile(
        fileId: string,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/myntra-sjit/upload-vinculum-file/${fileId}`,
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

    public static deleteMyntraSjitCartoonLabel(
        labelId: string
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "DELETE",
            url: `/project/myntra-sjit/delete-cartoon-label/${labelId}`,
            errors: {
                500: "Internal Server Error",
                404: "Label not found",
                400: "Bad Request",
            },
        });
    }

    public static viewAllCartonLabels(
        fileId: string
    ): CancelablePromise<Blob> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/project/myntra-sjit/carton-labels/view-all/${fileId}`,
            responseType: "blob",
            errors: {
                500: "Internal Server Error",
                404: "Carton labels not found",
                400: "Bad Request",
            },
        });
    }
}
