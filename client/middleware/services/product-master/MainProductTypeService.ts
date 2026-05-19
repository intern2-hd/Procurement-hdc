import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MainProductTypeService {
  /**
   * List all MainProductTypes
   */
  public static getAll(): CancelablePromise<Array<any>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/main-type/all",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Create a new MainProductType
   */
  public static create(body: {
    name: string;
    prefix_code: string;
    description: string;
    requires_hyphen?: boolean;
    requires_barcode?: boolean;
    is_finished_good_need_approval?: boolean;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/main-type/create",
      body: body,
      errors: {
        409: `name already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Edit an existing MainProductType
   */
  public static edit(
    id: number,
    name: string,
    prefix_code: string,
    description: string,
    requires_hyphen?: boolean,
    requires_barcode?: boolean,
    is_finished_good_need_approval?: boolean,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/product/main-type/edit",
      body: {
        id: id,
        name: name,
        prefix_code: prefix_code,
        description: description,
        requires_hyphen: requires_hyphen,
        requires_barcode: requires_barcode,
        is_finished_good_need_approval: is_finished_good_need_approval,
      },
      errors: {
        404: `MainProductType does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Delete a MainProductType
   */
  public static delete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/main-type/delete",
      body: { id: id },
      errors: {
        404: `MainProductType does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Get the next suggested SKU for a given main type + category combination.
   */
  public static getNextSku(
    mainTypeId: number,
    categoryId: number,
    isKid?: boolean,
    sizeId?: number,
  ): CancelablePromise<{
    suggested_sku: string;
    next_sequence: number;
    prefix: string;
    cat_code: string;
    kid_code: string;
    size_code: string;
    requires_hyphen: boolean;
    requires_barcode: boolean;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/main-type/next-sku",
      query: {
        main_type_id: mainTypeId,
        category_id: categoryId,
        is_kid: isKid,
        size_id: sizeId,
      },
      errors: {
        400: `main_type_id and category_id are required.`,
        404: `Type or category not found.`,
        500: `Internal server error.`,
      },
    });
  }
}
