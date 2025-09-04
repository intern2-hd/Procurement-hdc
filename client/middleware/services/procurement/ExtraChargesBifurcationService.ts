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


  public static getByPr(prid: number): CancelablePromise<Array<ExtraChargesBifurcation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/extra-charges-bifurcation/hdc/${prid}`,
      errors: {
        500: "Internal Server Error",
        // 204: "No Extra Charges Bifurcation in Database",
      },
    });
  }


  public static editByPr(body: any, prid: number): CancelablePromise<ExtraChargesBifurcation> {
    return __request(OpenAPI, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: body,
      url: `/procurement/extra-charges-bifurcation/edit/${prid}`,

      errors: {
        500: "Internal Server Error",
        204: "Extra Charges Bifurcation does not exist",
      },
    });
  }

  public static deleteByPr(prid:number): CancelablePromise<ExtraChargesBifurcation> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/extra-charges-bifurcation/delete/${prid}`,
      errors: {
        500: "Internal Server Error",
        204: "Extra Charges Bifurcation does not exist",
      },  
      }
 ) };
 
}
