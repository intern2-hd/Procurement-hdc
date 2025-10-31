import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";

export class ProcurementTypesService {
  /**
   * List all procurement types.
   * <br/>
   * @returns any A list of procurement types.
   * @throws ApiError
   */
  public static getProcurementTypes(): CancelablePromise<Array<ProcurementType>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/procurement-type/all",
      errors: {
        500: `Internal server error.`,
      },
    });
  }
}
