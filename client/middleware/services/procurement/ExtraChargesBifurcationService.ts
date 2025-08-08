import { ExtraChargesBifurcation } from "../../models/procurement/ExtraChargesBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class ExtraChargesBifurcationService {
  // Get Extra Charges Bifurcation by MR ID
  public static getByMR(
    mrid: number
  ): CancelablePromise<Array<ExtraChargesBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/extra-charges-bifurcation/list/${mrid}`,
      errors: {
        500: "Internal Server Error",
        // 204: "No Extra Charges Bifurcation in Database",
      },
    });
  }
}
