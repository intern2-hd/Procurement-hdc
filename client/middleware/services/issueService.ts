import type { CancelablePromise } from "../core/CancelablePromise";
import { OpenAPI } from "../core/OpenAPI";
import { request as __request } from "../core/request";

export class IssueService {
  /**
   * List all issues.
   * @returns any A list of all issues.
   * @throws ApiError
   */
  public static getIssues(params?: {
    status?: string;
    type?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/issues/",
      query: params,
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Get issue statistics.
   * @returns any Issue statistics.
   * @throws ApiError
   */
  public static getStats(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/issues/stats",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Batch update issues.
   * @returns any Update response.
   * @throws ApiError
   */
  public static batchUpdate(body: {
    issue_ids: number[];
    status?: string;
    owner_id?: number;
    remarks?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/api/issues/batch-update",
      body: body,
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Create a new issue manually.
   * @throws ApiError
   */
  public static createIssue(body: {
    issue_type: string;
    reference_type: string;
    reference_id: string;
    description?: string;
    priority?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/api/issues/",
      body: body,
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Sync image issues from warehouse.
   * @returns any Sync response.
   * @throws ApiError
   */
  /**
   * Get SKUs for dropdowns.
   * @returns any list of skus.
   * @throws ApiError
   */
  public static getSkus(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/api/issues/skus",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Sync image issues from warehouse.
   * @returns any Sync response.
   * @throws ApiError
   */
  public static syncImageIssues(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/api/issues/sync-image-issues",
      errors: {
        500: `Internal server error.`,
      },
    });
  }
}
