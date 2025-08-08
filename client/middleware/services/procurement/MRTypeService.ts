import { MRType } from "../../models/procurement/MRType";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MRTypeService {
  // List all MR Types
  public static getAllMRTypes(): CancelablePromise<Array<MRType>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr-type/list",
      errors: {
        500: "Internal Server Error",
        204: "No MR Type Found",
      },
    });
  }
}
