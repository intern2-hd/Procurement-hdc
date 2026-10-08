import { MRPaymentTimeline } from "../../models/procurement/MRPaymentTimeline";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MRPaymentTimelineService {
  // Get MR Payment Timelines by MR ID
  public static getByMR(
    mrid: number,
  ): CancelablePromise<Array<MRPaymentTimeline>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr-payment-timeline/list/${mrid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Payment Timelines in Database",
      },
    });
  }
}
