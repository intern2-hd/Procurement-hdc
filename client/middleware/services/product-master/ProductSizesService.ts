/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { ProductSize } from "../../models/product-master/ProductSize";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductSizesService {
  /**
   * List all productSize.
   * <br/>
   * @returns any A list of productSize.
   * @throws ApiError
   */
  public static getSizes(): CancelablePromise<Array<ProductSize>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/size/list",
      errors: {
        500: `Internal server error.`,
        403: `no size found.`,
      },
    });
  }
  /**
   * Create a new product size.
   * <br/>
   * @returns any Product size created successfully.
   * @throws ApiError
   */
  public static postProductSizeCreate(body: {
    name: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/size/create",
      body: body,
      errors: {
        403: `Size already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete a product size by ID.
   * <br/>
   * @returns any Product size deleted successfully.
   * @throws ApiError
   */
  public static deleteProductSizeDelete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/size/delete",
      body: { id: id },
      errors: {
        403: `The size does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
}
