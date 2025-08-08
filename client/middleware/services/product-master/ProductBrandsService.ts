/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { ProductBrand } from "../../models/product-master/ProductBrand";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductBrandsService {
  /**
   * List all productSize.
   * <br/>
   * @returns any A list of productSize.
   * @throws ApiError
   */
  public static getBrands(): CancelablePromise<Array<ProductBrand>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/brand/list",
      errors: {
        500: `Internal server error.`,
        403: `no brand found.`,
      },
    });
  }
  /**
   * Create a new product brand.
   * <br/>
   * @returns any Product brand created successfully.
   * @throws ApiError
   */
  public static postProductBrandCreate(body: {
    name: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/brand/create",
      body: body,
      errors: {
        403: `Brand already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete a product brand by ID.
   * <br/>
   * @returns any Product brand deleted successfully.
   * @throws ApiError
   */
  public static deleteProductBrandDelete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/brand/delete",
      body: { id: id },
      errors: {
        403: `The brand does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
}
