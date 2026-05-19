/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductsImageService {
  /**
   * Serve an uploaded image file by filename.
   * <br/>
   * @param filename The name of the file to serve.
   * @returns any The image file served with the appropriate MIME type.
   * @throws ApiError
   */
  public static getProductImageUploads(filename: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/image/uploads/{filename}",
      path: {
        filename: filename,
      },
      errors: {
        404: `Error if the file is not found.`,
      },
    });
  }
  /**
   * Retrieve URLs of all images associated with a specific product.
   * <br/>
   * @param productId The ID of the product whose images are being requested.
   * @returns any A list of image URLs for the specified product.
   * @throws ApiError
   */
  public static getProductImageImages(productId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/image/{product_id}/images",
      path: {
        product_id: productId,
      },
    });
  }
  /**
   * Upload images for a specific product.
   * <br/>Accepts up to 5 image files in the 'images' form-data field and saves them<br/>to the configured upload folder. Each file is renamed to a unique name<br/>based on the product ID and a UUID.<br/><br/>
   * @param productId The ID of the product to associate images with.
   * @param images The images to be uploaded for the product.
   * @returns any Images successfully uploaded.
   * @throws ApiError
   */
  public static postProductImageImages(
    productId: number,
    images: Array<Blob>,
    type: string = "normal",
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/image/upload/{product_id}",
      path: {
        product_id: productId,
      },
      query: {
        type: type,
      },
      formData: {
        images: images,
      },
      errors: {
        400: `Error if more than 5 images are uploaded.`,
      },
    });
  }

  public static deleteProductImages(productId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/image/delete/{product_id}",
      path: {
        product_id: productId,
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
