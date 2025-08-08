import { MRReason } from "../../models/procurement/MRReason";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MRReasonService {
  // List all MR Reasons
  public static getAllMRReasons(): CancelablePromise<Array<MRReason>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr-reason/list",
      errors: {
        500: "Internal Server Error",
        204: "No MR Reason Found",
      },
    });
  }
}
