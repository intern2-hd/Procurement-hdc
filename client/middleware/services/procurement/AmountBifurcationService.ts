import { AmountBifurcation } from "../../models/procurement/AmountBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class AmountBifurcationService {
  // Get Amount Bifurcation by MR ID
  public static getByMR(mrid: number): CancelablePromise<Array<AmountBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/amount-bifurcation/list/${mrid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Amount Bifurcation in Database",
      },
    });
  }
}
