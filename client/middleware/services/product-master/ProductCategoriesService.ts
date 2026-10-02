/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { ProductCategory } from "../../models/product-master/ProductCategory";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductCategoriesService {
  /**
   * List all productCategory.
   * <br/>
   * @returns any A list of productCategory.
   * @throws ApiError
   */
  public static getProductCategories(): CancelablePromise<Array<ProductCategory>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/category/list",
      errors: {
        500: `Internal server error.`,
        403: `no category found.`,
      },
    });
  }
  /**
   * Create a new product category.
   * <br/>
   * @returns any Product category created successfully.
   * @throws ApiError
   */
  public static postProductCategoryCreate(body: {
    description: string;
    code: string;
    type?: string;
    three_letter_code?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/category/create",
      body: body,
      errors: {
        403: `Category code already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete a product category.
   * <br/>
   * @returns any Product category deleted successfully.
   * @throws ApiError
   */
  public static deleteProductCategoryDelete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/category/delete",
      body: { id: id },
      errors: {
        403: `Product category does not exist or has subcategories.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Edit an existing product category.
   * <br/>
   * @returns any Product category updated successfully.
   * @throws ApiError
   */
  public static patchProductCategoryEdit(
    id: number,
    code: string,
    description: string,
    three_letter_code?: string,
    type?: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/product/category/edit",
      body: {
        id: id,
        code: code,
        description: description,
        three_letter_code: three_letter_code,
        type: type,
      },
      errors: {
        403: `Product category does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * List all Raw Material Categories.
   * @returns any A list of raw material categories.
   * @throws ApiError
   */
  public static getRawMaterialCategories(): CancelablePromise<
    Array<ProductCategory>
  > {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/category/rm/list",
      errors: {
        500: `Internal server error.`,
        204: `No RM categories found.`,
      },
    });
  }

  /**
   * Create a new Raw Material Category.
   * @returns any RM category created successfully.
   * @throws ApiError
   */
  public static postRawMaterialCategoryCreate(body: {
    description: string;
    code: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/category/rm/create",
      body: body,
      errors: {
        403: `RM Category code already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Edit an existing Raw Material Category.
   * @returns any RM category updated successfully.
   * @throws ApiError
   */
  public static patchRawMaterialCategoryEdit(
    id: number,
    code: string,
    description: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/product/category/rm/edit",
      body: { id: id, code: code, description: description },
      errors: {
        403: `RM Category does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
}
