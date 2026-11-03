import type { Product } from "../../models/product-master/Product";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";
export class ProductsService {
  /**
   * Retrieve products by a list of IDs.
   * <br/>
   * @param ids Array of product IDs.
   * @returns any list of matching products.
   * @throws ApiError
   */
  public static getProductsByIds(
    ids: Array<number>,
  ): CancelablePromise<Array<Product>> {
    const query = ids.join(",");

    return __request(OpenAPI, {
      method: "GET",
      url: "/product/ids",
      query: {
        ids: query,
      },
      errors: {
        400: `Bad request.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Get dynamic pending actions list.
   * <br/>
   * @returns any The list of active pending actions.
   * @throws ApiError
   */
  public static getProductPendingActionSummary(): CancelablePromise<{
    active_actions: string[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/pending-action-summary",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * List all products.
   * <br/>
   * @returns any A paginated list of products.
   * @throws ApiError
   */
  public static getProducts(
    page: number = 1,
    perPage: number = 10,
    searchTerm?: string,
    mainTypeId?: number | null,
    productType?: string | null,
    categoryIds?: number[],
    rmCategoryIds?: number[],
    isApproved?: boolean | null,
    approvalStage?: string | null,
    year?: number | null,
    month?: number | null,
    pendingAction?: string | null,
  ): CancelablePromise<{
    products?: Array<Product>;
    pagination?: {
      total_items: number;
      total_pages: number;
      current_page: number;
      per_page: number;
      has_next: boolean;
      has_prev: boolean;
      next_page?: string;
      prev_page?: string;
    };
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/",
      query: {
        page,
        per_page: perPage,
        ...(searchTerm ? { search: searchTerm } : {}),
        ...(mainTypeId !== undefined && mainTypeId !== null
          ? { main_type_id: mainTypeId }
          : {}),
        ...(productType ? { type: productType } : {}),
        ...(categoryIds && categoryIds.length > 0
          ? { category_ids: categoryIds.join(",") }
          : {}),
        ...(rmCategoryIds && rmCategoryIds.length > 0
          ? { rm_category_ids: rmCategoryIds.join(",") }
          : {}),
        ...(isApproved !== undefined && isApproved !== null
          ? { is_approved: isApproved.toString() }
          : {}),
        ...(approvalStage ? { approval_stage: approvalStage } : {}),
        ...(year ? { year } : {}),
        ...(month ? { month } : {}),
        ...(pendingAction ? { pending_action: pendingAction } : {}),
      },
      errors: {
        500: `Internal server error.`,
      },
    });
  }
  // List all Products
  public static getAllProducts(
    assemblingOnly?: boolean,
  ): CancelablePromise<Array<Product>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/all",
      query: assemblingOnly ? { assembling_only: "true" } : undefined,
      errors: {
        500: "Internal Server Error",
        204: "No Products in Database",
      },
    });
  }
  /**
   * Create a new product.
   * <br/>
   * @param body
   * @returns any Product created successfully.
   * @throws ApiError
   */
  public static postProductCreate(body: {
    /**
     * The barcode of the product.
     */
    barcode?: string;
    asin?: string;
    myntra_style_id?: string;
    myntra_sjit_style_id?: string;
    nykaa_style_id?: string;
    nykaa_fashion_style_id?: string;
    blinkit_item_code?: string;

    /**
     * The category of the product.
     */
    category?: string;
    /**
     * The color of the product.
     */
    color?: string;
    /**
     * The height dimension of the product.
     */
    height_dimension?: number;
    /**
     * The HSN code of the product.
     */
    hsn?: string;
    /**
     * The URL of the product's image.
     */
    image_url?: string;
    /**
     * The length dimension of the product.
     */
    length_dimension?: number;
    /**
     * The material of the product.
     */
    material?: string;
    /**
     * The name of the product.
     */
    name?: string;
    /**
     * The size of the product.
     */
    size?: string;
    /**
     * The product's SKU.
     */
    sku?: string;
    fnsku?: string;
    /**
     * The sub-category of the product.
     */
    sub_category?: string;
    /**
     * The unit of measure for the product.
     */
    unit_of_measure?: string;
    /**
     * The weight of the product.
     */
    weight?: number;
    /**
     * The width dimension of the product.
     */
    width_dimension?: number;

    calculated_mrp?: number;
    mrp?: number;
    cop?: number;
    landing_price?: number;
    cogs?: number;
    description?: string;
    remark?: string;
    asp?: number;
    fabricIds?: Array<number>;
    competitor_price?: number;
    min_launch_qty?: number;
    tagIds?: Array<number>;
    preferred_vendor_ids?: Array<number>;
    procurement_type_ids?: Array<number>;
    is_bundle?: boolean;
    main_product_type_id?: number;
    npd_project_id?: number;
    npd_ticket_id?: number;
  }): CancelablePromise<{
    id?: number;
    name?: string;
    sku?: string;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/create",
      body: body,
      errors: {
        409: `Barcode or SKU already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Create a new product, BOM, and Images in a single transaction.
   * <br/>
   * @param productData
   * @param bombingData
   * @param images
   * @returns any Product created successfully.
   * @throws ApiError
   */
  public static postProductCreateFullTransaction(
    productData: any,
    bombingData: any[],
    images: File[],
  ): CancelablePromise<{
    id?: number;
    name?: string;
    sku?: string;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/create",
      formData: {
        productData: JSON.stringify(productData),
        bombingData: JSON.stringify(bombingData),
        images: images,
      },
      mediaType: "multipart/form-data",
      errors: {
        409: `Barcode or SKU already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete a product.
   * <br/>
   * @param body
   * @returns any Product deleted successfully.
   * @throws ApiError
   */
  public static deleteProductDelete(body: {
    /**
     * The ID of the product to delete.
     */
    id?: number;
  }): CancelablePromise<{
    message?: string;
  }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/product/delete",
      body: body,
      errors: {
        403: `Product does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Edit an existing product.
   * <br/>
   * @param body
   * @returns any Product updated successfully.
   * @throws ApiError
   */
  public static patchProductEdit(body: {
    /**
     * The barcode of the product.
     */
    barcode?: string;
    myntra_style_id?: string;
    myntra_sjit_style_id?: string;
    asin?: string;
    nykaa_style_id?: string;
    nykaa_fashion_style_id?: string;
    blinkit_item_code?: string;
    /**
     * The category of the product.
     */
    category?: string;
    /**
     * The color of the product.
     */
    color?: string;
    /**
     * The height dimension of the product.
     */
    height_dimension?: number;
    /**
     * The HSN code of the product.
     */
    hsn?: string;
    /**
     * The ID of the product to edit.
     */
    id?: number;
    /**
     * The URL of the product's image.
     */
    image_url?: string;
    /**
     * The length dimension of the product.
     */
    length_dimension?: number;
    /**
     * The material of the product.
     */
    material?: string;
    /**
     * The name of the product.
     */
    name?: string;
    /**
     * The size of the product.
     */
    size?: string;
    /**
     * The product's SKU.
     */
    sku?: string;
    /**
     * The sub-category of the product.
     */
    sub_category?: string;
    /**
     * The unit of measure for the product.
     */
    unit_of_measure?: string;
    /**
     * The weight of the product.
     */
    weight?: number;
    /**
     * The width dimension of the product.
     */
    width_dimension?: number;
    calculated_mrp?: number;
    mrp?: number;
    cop?: number;
    fnsku?: string;
    landing_price?: number;
    cogs?: number;
    description?: string;
    remark?: string;
    asp?: number;
    fabricIds?: Array<number>;
    competitor_price?: number;
    min_launch_qty?: number;
    tagIds?: Array<number>;
    preferred_vendor_ids?: Array<number>;
    procurement_type_ids?: Array<number>;
    is_bundle?: boolean;
    main_product_type_id?: number;
    npd_project_id?: number;
    npd_ticket_id?: number;
  }): CancelablePromise<{
    message?: string;
  }> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/product/edit",
      body: body,
      errors: {
        403: `Product does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Get a single product's details by ID.
   * <br/>
   * @param body
   * @returns Product Product details retrieved successfully.
   * @throws ApiError
   */
  public static getProductGet(
    /**
     * The ID of the product to retrieve.
     */
    id?: number,
  ): CancelablePromise<Product> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/get?id=${id}`,
      errors: {
        403: `Product does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  public static postProductBulkImport(file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/product/import`,
      formData: {
        file: file, // This is the key - formData with 'file' property
      },
      errors: {
        403: `Product does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  public static postProductBulkUpdateStock(
    file: File,
    updateDate?: Date,
  ): CancelablePromise<any> {
    // Construct a plain object for the formData property
    const formDataPayload: { file: File; update_date?: string } = {
      file: file,
    };

    if (updateDate) {
      // Manually build the date string to avoid timezone conversion
      const year = updateDate.getFullYear();
      const month = String(updateDate.getMonth() + 1).padStart(2, "0"); // Months are 0-indexed, so add 1
      const day = String(updateDate.getDate()).padStart(2, "0");

      formDataPayload.update_date = `${year}-${month}-${day}`;
    }

    return __request(OpenAPI, {
      method: "POST",
      url: "/product/bulk-update-stock",
      formData: formDataPayload, // Pass the plain object here
      mediaType: "multipart/form-data",
      errors: {
        400: `Bad Request: The file may be missing or have incorrect columns.`,
        500: `Internal server error.`,
      },
    });
  }

  public static getProductBulkExport(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/export-jwt",
      mediaType: "blob",
      errors: {
        500: "Internal Server Error",
        204: "No Products in the Database",
      },
    });
  }

  public static uploadTechFile(
    product_id: string,
    pdf: File,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/product/upload-techfile/${product_id}`,
      formData: {
        file: pdf, // ✅ MUST match backend "file"
      },
      mediaType: "multipart/form-data",
      errors: {
        500: "Internal Server Error",
        404: "Details not found for this order number",
        400: "Bad Request",
      },
    });
  }

  public static convertBlob(response: any): any {
    // Create blob from response data
    const blob = new Blob([response], {
      type: "text/csv",
    });

    // Create download link
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Product-Master-Data.csv";

    // Trigger download
    document.body.appendChild(link);
    link.click();

    // Cleanup
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }
  catch(error: any) {
    console.error("Download failed:", error);
    // Handle error appropriately
  }
  public static getRawMaterialsByCategory(
    categoryId: number,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/rm-list-fast",
      query: { category_id: categoryId },
    });
  }
  /**
   * Bulk update bin locations using an Excel file
   * @param file The Excel or CSV file object
   */
  public static putBulkBinUpdate(file: File): CancelablePromise<any> {
    // ❌ REMOVE: const formData = new FormData();
    // ❌ REMOVE: formData.append("file", file);

    return __request(OpenAPI, {
      method: "PUT",
      url: "/product/bulk-update-bins",
      // ✅ PASS A PLAIN OBJECT matching the working uploadTechFile pattern
      formData: {
        file: file,
      },
      mediaType: "multipart/form-data",
      errors: {
        400: "Bad Request - Check file columns",
        500: "Internal Server Error",
      },
    });
  }
  public static getBarcodePendingCount(): CancelablePromise<{ count: number }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/pending/barcode-count",
    });
  }

  public static downloadBarcodeExport(): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/pending/barcode-export",

      errors: {
        404: "No products pending barcode generation",
        500: "Internal Server Error",
      },
    });
  }

  public static getVinculumPendingCount(): CancelablePromise<{ count: number }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/pending/vinculum-count",
    });
  }

  public static getVinculumPendingList(): CancelablePromise<{
    products: { sku: string; name: string }[];
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/product/pending/vinculum-list",
      errors: {
        403: "Unauthorized",
        500: "Internal Server Error",
      },
    });
  }

  public static downloadVinculumExport(
    hierarchyMapping: Record<string, string>,
    productIds?: number[],
  ): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/product/pending/vinculum-export",
      body: {
        hierarchy_mapping: hierarchyMapping,
        product_ids: productIds,
      },

      errors: {
        403: "Unauthorized",
        404: "No products pending vinculum generation",
        500: "Internal Server Error",
      },
    });
  }

  public static getProductsByTicket(
    ticketId: number,
  ): CancelablePromise<{
    ticket_id: number;
    project_name: string;
    products: { id: number; sku: string; name: string }[];
    product_ids: number[];
    count: number;
    message?: string;
  }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/product/ticket-products/${ticketId}`,
      errors: {
        403: "Unauthorized",
        404: "Ticket not found",
        500: "Internal Server Error",
      },
    });
  }
}

