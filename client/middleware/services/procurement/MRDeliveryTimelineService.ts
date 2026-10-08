import { MRDeliveryTimeline } from "../../models/procurement/MRDeliveryTimeline";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MRDeliveryTimelineService {
  // Get MR Delivery Timelines by MR ID
  public static getByMR(
    mrid: number,
  ): CancelablePromise<Array<MRDeliveryTimeline>> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/mr-delivery-timeline/list/${mrid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Delivery Timelines in Database",
      },
    });
  }
}
