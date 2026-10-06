/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { CancelablePromise } from "../core/CancelablePromise";
import { OpenAPI } from "../core/OpenAPI";
import { request as __request } from "../core/request";
export class UserRolesService {
  /**
   * List all user roles.
   * <br/>
   * @returns any A list of all user roles.
   * @throws ApiError
   */
  public static getAllUserRole(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/user/role/list",
      errors: {
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Create a new user role.
   * <br/>
   * @returns any Role created successfully.
   * @throws ApiError
   */
  public static postUserRoleCreate(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/role/create",
      errors: {
        403: `Role already exists.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Delete a user role by ID.
   * <br/>
   * @returns any Role deleted successfully.
   * @throws ApiError
   */
  public static deleteUserRoleDelete(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/user/role/delete",
      errors: {
        500: `Internal server error.`,
      },
      
    });
  }
}
