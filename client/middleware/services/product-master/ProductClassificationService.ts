/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { ProductClassificationResponse } from "../../models/product-master/ProductClassification";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductClassificationsService {
  /**
   * List all productCategory.
   * <br/>
   * @returns any A list of productCategory.
   * @throws ApiError
   */
  public static getClassifications(): CancelablePromise<
    Array<ProductClassificationResponse>
  > {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/classification/list",
      errors: {
        500: `Internal server error.`,
        403: `no category found.`,
      },
    });
  }
}
