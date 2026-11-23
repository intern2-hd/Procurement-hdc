import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type ProductBombingSku = {
  id: number;
  sku: string;
  name?: string;
  unit_of_measure: string;
  quantity: number;
  product_id: number;
  component_id?: number;
  level?: number;
  image_url: string;
  type: string;
  has_child_bom?: boolean;
  is_procured?: boolean;
  procurement_types?: string[];
  previous_purchase_rate?: number | null;
};
export type BomComponentEdit = {
  id?: number; // Exists for updates, null/undefined for new components
  sku: string;
  unit_of_measure: string;
  quantity: number;
  level?: number;
  image_url: string;
};

export type BomingEditPayload = {
  /** The ID of the parent product (the bundle/BOM). */
  product_id: number;
  /** The final list of all components (new, existing, and updated). */
  bombing: Array<BomComponentEdit>;
};

export class ProductBomingService {
  public static getBomingskus(
    is_bundle?: boolean,
  ): CancelablePromise<Array<ProductBombingSku>> {
    const url =
      is_bundle !== undefined
        ? `/product/bombing/skus?is_bundle=${is_bundle}`
        : "/product/bombing/skus";
    return __request(OpenAPI, {
      method: "GET",
      url: url,
      errors: {
        500: `Internal server error.`,
        403: `no sku found.`,
      },
    });
  }

  public static postProductionBoming(body: {
    product_id: number;
    sku: string;
    unit_of_measure: string;
    quantity: number;
    level?: number;
    image_url: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/bombing/create",
      body: body,
      errors: {
        400: `Missing required fields, or component SKU is not Finished Goods or Packaging.`,
        409: `Bombing already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getBomingByProductId(productId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/bombing/get/${productId}`,
      errors: {
        403: `No bombing found for this product.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getNewBomingByProductId(productId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/bombing/get-Modified-Bom-Data/${productId}`,
      errors: {
        403: `No bombing found for this product.`,
        500: `Internal server error.`,
      },
    });
  }

  public static patchBomingEdit(body: BomingEditPayload): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/product/bombing/edit",
      body: body,
      errors: {
        400: `Missing required fields, or a component SKU is not Finished Goods or Packaging.`,
        403: `No bombing found for this product.`,
        500: `Internal server error.`,
      },
    });
  }

  public static approveBom(productId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/product/bombing/approve/${productId}`,
      errors: {
        403: `No bombing found for this product.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getBomHistory(productId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/bombing/history/${productId}`,
      errors: {
        403: `No bombing history found for this product.`,
        500: `Internal server error.`,
      },
    });
  }
}
