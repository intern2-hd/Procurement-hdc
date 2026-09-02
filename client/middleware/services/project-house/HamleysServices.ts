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

public static uploadHamleysVinculumFile(
        hamleys_file_id: number,
        file: File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/hamleys/vinculum/process/${hamleys_file_id}`,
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

    public static getHamleysVinculumComparison(
  hamleys_file_id: number
): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/project/hamleys/vinculum/compare/${hamleys_file_id}`,
    errors: {
      404: "Comparison not found",
      500: "Internal Server Error",
    },
  });
}

public static uploadHamleysEwayBill(
        file_id:string,
        pdf:File
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "POST",
            url: `/project/hamleys/upload-ewaybill/${file_id}`,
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


    public static getHamleysEwayBillComparison(
  file_id: number
): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: `/project/hamleys/ewaybill/compare/${file_id}`,
    errors: {
      404: `Not found ${file_id}`,
      500: "Internal server error",
    },
  });
}


public static approveHamleysDispatch(
    file_id: number,
    force_approve: boolean = false,
    remarks: string = "",
    delay_remark: string = ""
): CancelablePromise<{ status: string; message: string; details?: string[] }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/hamleys/approve-dispatch/${file_id}`,
        body: {
            force_approve: force_approve,
            remarks: remarks,
            delay_remark:delay_remark
        },
        errors: {
            400: "Critical Mismatches Found",
            404: "Record Not Found",
            500: "Internal Server Error",
        },
    });
}

public static saveRemainingQtyRemark(file_id: number, remark: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/hamleys/hamleys-remaining-qty-remark/${file_id}`,
        body: { remark },
    });
}

public static addCourierCharges(
    file_id: number,
    courier_charges: number,
    is_courier_charge_available: boolean = true
): CancelablePromise<{ message: string; security_otp: string }> {
    return __request(OpenAPI, {
        method: "POST",
        url: `/project/hamleys/add-courier-charges/${file_id}`,
        body: {
            courier_charges: courier_charges,
            is_courier_charge_available: is_courier_charge_available,
        },
        errors: {
            400: "Courier charges required or Ticket not approved",
            404: "Record Not Found",
            500: "Internal Server Error",
        },
    });
}

public static getReadyForSecurity(): CancelablePromise<{ data: any[] }> {
    return __request(OpenAPI, {
        method: "GET",
        url: `/project/hamleys/ready-for-security`,
        errors: {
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
        url: `/project/hamleys/verify-otp/${file_id}`,
        body: {
            otp: otp,
        },
        errors: {
            400: "Invalid OTP",
            404: "Record Not Found",
            500: "Internal Server Error",
        },
    });
}

}