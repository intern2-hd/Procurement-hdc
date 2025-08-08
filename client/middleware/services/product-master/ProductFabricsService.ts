/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { ProductFabric } from "../../models/product-master/ProductFabric";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductFabricsService {
  /**
   * List all productFabric.
   * <br/>
   * @returns any A list of productFabric.
   * @throws ApiError
   */
  public static getProductFabrics(): CancelablePromise<Array<ProductFabric>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/fabric/list",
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
  public static postProductFabricCreate(body: {
    name: string;
    description: string;
    code: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/fabric/create",
      body: body,
      errors: {
        403: `Fabric code already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete a product Fabric.
   * <br/>
   * @returns any Product Fabric deleted successfully.
   * @throws ApiError
   */
  public static deleteProductFabricDelete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/fabric/delete",
      body: { id: id },
      errors: {
        403: `Product Fabric does not exist or has subcategories.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Edit an existing product Fabric.
   * <br/>
   * @returns any Product Fabric updated successfully.
   * @throws ApiError
   */
  public static patchProductFabricEdit(body: {
    id: number;
    code: string;
    name: string;
    description: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/product/fabric/edit",
      body: body,
      errors: {
        403: `Product Fabric does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Edit an existing product Fabric.
   * <br/>
   * @returns any Product Fabric updated successfully.
   * @throws ApiError
   */
  public static postProductFabricAssign(body: {
    id: number;
    product_id: number;
    fabric_ids: [];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/fabric/assign-fabrics",
      body: body,
      errors: {
        403: `Product Fabric or Fabrics does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  public static patchProductFabricRemove(body: {
    id: number;
    product_id: number;
    fabric_ids: [];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/fabric/remove-fabrics",
      body: body,
      errors: {
        403: `Product Fabric or Fabrics does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  public static getProductFabricList(product_id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/fabric/${product_id}`,
      errors: {
        403: `Product Fabric or Fabrics does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
}
