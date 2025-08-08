/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { HsnCode } from "../../models/product-master/HsnCode";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class HsnCodesService {
  /**
   * List all hsncodes.
   * <br/>
   * @returns any A list of hsncodes.
   * @throws ApiError
   */
  public static getCodes(): CancelablePromise<Array<HsnCode>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/hsn/list",
      errors: {
        500: `Internal server error.`,
        203: `no codes found.`,
      },
    });
  }
  /**
   * Create a new HSN code.
   * <br/>
   * @returns any HSN code created successfully.
   * @throws ApiError
   */
  public static postHsnCreate(body: {
    code: string;
    tax: number;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/hsn/create",
      body: body,
      errors: {
        403: `HSN code already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete an HSN code by ID.
   * <br/>
   * @returns any HSN code deleted successfully.
   * @throws ApiError
   */
  public static deleteHsnDelete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/hsn/delete",
      body: { id: id },
      errors: {
        403: `The HSN code does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
}
