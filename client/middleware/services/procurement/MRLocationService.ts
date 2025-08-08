import { MRLocation } from "../../models/procurement/MRLocation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MRLocationService {
  // List all MR Locations
  public static getAllMRLocations(): CancelablePromise<Array<MRLocation>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr-location/list",
      errors: {
        500: "Internal Server Error",
        204: "No MR Location found",
      },
    });
  }
}
