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

    public static getAllGateEntries(page: number, limit: number): CancelablePromise<any> {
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

}