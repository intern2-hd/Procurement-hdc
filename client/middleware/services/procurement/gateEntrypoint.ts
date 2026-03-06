import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { GateEntryBifurcation } from "@/middleware/models/procurement/GateEntryBifurcation";


export class GateEntryPointService{
    public static createGateEntry(body:GateEntryBifurcation):CancelablePromise<any>{
        return __request(OpenAPI,{
            method:"POST",
            url:"/procurement/gate-entry/create",
            body: body,
            errors: {
                500: "Internal Server Error",
              },
        })

    }

    public static getGateEntryPoPending(page: number, limit: number): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: "/procurement/gate-entry/list",
    query: {
      page,
      limit,
    },
    errors: {
      500: "Internal Server Error",
    },
  });
}

public static getGateEntryByInvoiceUpload(page: number, limit: number): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: "/procurement/gate-entry/list/po-uploaded",
    query: {
      page,
      limit,
    },
    errors: {
      500: "Internal Server Error",
    },
  });
}
public static getGateEntryByChallanUpload(page:number,limit:number):CancelablePromise<any>{
    return __request(OpenAPI,{
      method:"GET",
      url:"/procurement/gate-entry/list/challan-list",
      query:{
        page,
        limit,

      },
      errors:{
        500:"Internal Server Error",
      }

    })
}

public static getGateEntryByGrnUpload(page: number, limit: number): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: "/procurement/gate-entry/list/pb-uploaded",
    query: {
      page,
      limit,
    },
    errors: {
      500: "Internal Server Error",
    },
  });
}

public static getGateEntryByClosed(page: number, limit: number): CancelablePromise<any> {
  return __request(OpenAPI, {
    method: "GET",
    url: "/procurement/gate-entry/list/process-closed",
    query: {
      page,
      limit,
    },
    errors: {
      500: "Internal Server Error",
    },
  });
}
  public static getGateEntryById(id: number): CancelablePromise<GateEntryBifurcation> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/gate-entry/detail/${id}`,
      errors: {
        500: "Internal Server Error",
        204: `Gate Entry with ${id} is not present in Database`,
      },
    });
  }

  public static openPoList(): CancelablePromise<any>
{
    return __request(OpenAPI,{
        method:"GET",
        url:"/procurement/gate-entry/open-po/list",
        errors:{
            500:"Internal Server Error",
        },
    });
}

public static updateGateEntry(id:number,body:GateEntryBifurcation):CancelablePromise<any>{
    return __request(OpenAPI,{
        method:"PUT",
        url:`/procurement/gate-entry/update-status/${id}`,
        body: body,
        errors: {
            500: "Internal Server Error",
          },
    })
}

public static updateGateEntryExtra(id: number, body: any): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "PUT",
        url: `/procurement/gate-entry/update-extra/${id}`,
        body: body,
        errors: {
            500: "Internal Server Error",
        },
    });
}

/**
 * Updates only the remarks for a specific gate entry.
 * @param id The ID of the gate entry
 * @param remarks The new remarks string
 * @returns CancelablePromise<any>
 */
public static updateGateEntryRemarks(id: number, remarks: string): CancelablePromise<any> {
    return __request(OpenAPI, {
        method: "PUT",
        url: `/procurement/gate-entry/update-remarks/${id}`,
        body: { remarks: remarks },
        errors: {
            400: "Remarks field is required",
            404: "Gate entry not found",
            500: "Internal Server Error",
        },
    });
}

}