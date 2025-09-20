import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
import { ProductTag } from "../../models/product-master/ProductTag";
export class ProductTagsService {
  public static getProductTags(): CancelablePromise<{ tags: ProductTag[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/tag/list",
      errors: {
        500: `Internal server error.`,
        204: `no tags found.`,
      },
    });
  }
  public static postProductTagCreate(body: {
    name: string;
    owners?: string | null;
  }): CancelablePromise<ProductTag> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/tag/create",
      body: body,
      errors: {
        403: `Fabric code already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  public static deleteProductTagDelete(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/tag/delete",
      body: { id: id },
      errors: {
        403: `Product Fabric does not exist or has subcategories.`,
        500: `Internal server error.`,
      },
    });
  }
  public static postProductTagAssign(body: {
    id: number;
    product_id: number;
    tag_ids: number[];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/tag/assign-tags",
      body: body,
      errors: {
        403: `Product tag or tags does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  public static patchProductTagRemove(body: {
    id: number;
    product_id: number;
    tag_ids: [];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/tag/remove-tags",
      body: body,
      errors: {
        403: `Product tag or tags does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  public static getProductTagList(product_id: number): CancelablePromise<{
    product_id: number;
    product_name: string;
    tags: ProductTag[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/tag/${product_id}`,
      errors: {
        403: `Product tag or tags does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getProductTypes(): CancelablePromise<string[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/types", // You will need to create this simple backend endpoint
    });
  }
  // Add this method to get all unique owners
  public static getAllOwners(): CancelablePromise<string[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/tag/owners",
      errors: {
        500: `Internal Server Error`,
      },
    });
  }

  // Add this method to get collections filtered by an owner
  public static getCollectionsByOwner(
    ownerName: string,
  ): CancelablePromise<ProductTag[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/tag/by_owner",
      query: {
        owner_name: ownerName,
      },
      errors: {
        400: `owner_name parameter is required`,
        500: `Internal Server Error`,
      },
    });
  }
}
