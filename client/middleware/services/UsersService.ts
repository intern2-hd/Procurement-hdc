/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { CancelablePromise } from "../core/CancelablePromise";
import { OpenAPI } from "../core/OpenAPI";
import { request as __request } from "../core/request";
import { User } from "../models/User";
export class UsersService {
  /**
   * List all users.
   * <br/>
   * @returns any A list of all users.
   * @throws ApiError
   */
  public static getAllUser(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/user/list",
      errors: {
        500: `Internal server error.`,
      },
    });
  }

  /**
   * List all users.
   * <br/>
   * @returns any A list of all users.
   * @throws ApiError
   */
  public static getAllWorkers(location?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/user/worker-list",
      query: { location },
      errors: {
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Check if the JWT token is valid.
   * <br/>
   * @returns any JWT token is valid. Returns user ID and role.
   * @throws ApiError
   */
  public static postUserCheckjwt(): CancelablePromise<{
    /**
     * The user's ID.
     */
    email?: string;
    /**
     * The user's role ID.
     */
    user_role?: number;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/checkjwt",
      errors: {
        401: `Unauthorized (e.g., missing or invalid token).`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Create a new user.
   * <br/>
   * @returns any User created successfully.
   * @throws ApiError
   */
  public static postUserCreate(body: {
    name: string;
    phone_number: string | undefined;
    email: string | undefined;
    password: string | undefined;
    role: number;
    location?: string;
    payment_mode?: string;
    bene_account_name?: string;
    bene_account_no?: string;
    bene_ifsc?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/create",
      body: body,
      errors: {
        403: `Email already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Create a new user.
   * <br/>
   * @returns any User created successfully.
   * @throws ApiError
   */
  public static postWorkerCreate(body: {
    name: string;
    phone_number: string | undefined;
    email: string | undefined;
    password: string | undefined;
    department?: string | number;
    role?: number;
    location?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/create-worker",
      body: body,
      errors: {
        403: `Email already exists.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Edit an existing user.
   * <br/>
   * @returns any User updated successfully.
   * @throws ApiError
   */
  public static patchUserEdit(body: {
    id: number;
    email: string | undefined;
    password: string | undefined;
    role: number;
    name: string | undefined;
    phone_number: string | undefined;
    location?: string;
    payment_mode?: string;
    bene_account_name?: string;
    bene_account_no?: string;
    bene_ifsc?: string;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: "/user/edit",
      body: body,
      errors: {
        403: `User does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Update a worker's details.
   * <br/>
   * @returns any Worker updated successfully.
   * @throws ApiError
   */
  public static putWorkerUpdate(
    worker_id: number,
    body: {
      name: string | undefined;
      phone_number: string | undefined;
      email: string | undefined;
      password: string | undefined;
      department?: string | number;
      role?: number;
      location?: string;
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/user/update-worker/${worker_id}`,
      body: body,
      errors: {
        403: `Worker does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Delete a Worker by ID.
   * <br/>
   * @returns any User deleted successfully.
   * @throws ApiError
   */
  public static deleteWorker(user: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/user/delete-worker/${user}`,
      errors: {
        403: `The worker does not exist.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Delete a user by ID.
   * <br/>
   * @returns any User deleted successfully.
   * @throws ApiError
   */
  public static deleteUserDelete(user: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: "/user/delete",
      body: { id: user },
      errors: {
        403: `The user does not exist.`,
        500: `Internal server error.`,
      },
    });
  }
  /**
   * Authenticate a user and return a JWT token.
   * <br/>
   * @returns any User authenticated successfully. Returns a JWT token.
   * @throws ApiError
   */
  public static postUserLogin(
    email: string,
    password: string,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/login",
      body: {
        email: email,
        password: password,
      },
      errors: {
        401: `Incorrect email or password.`,
        500: `Internal server error.`,
      },
    });
  }

  // Vendor Services

  // List all Vendors
  public static getAllVendors(): CancelablePromise<Array<User>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/user/vendor/list",
      errors: {
        500: "Internal Server Error",
        204: "No Vendors Found",
      },
    });
  }

  // Get a vendor from its id
  public static getVendor(id: number): CancelablePromise<User> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/user/vendor/${id}`,
      errors: {
        500: "Internal Server Error",
        204: `Vendor with ID ${id} not found in Database`,
      },
    });
  }

  public static postOTPLogin(phone: string, otp: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/vendor/verify-otp",
      body: {
        phone: phone,
        otp: otp,
      },
      errors: {
        400: `Phone and OTP are required.`,
        401: `Invalid OTP.`,
        500: `Internal server error.`,
      },
    });
  }

  public static postSendOTP(phone: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/vendor/send-otp",
      body: {
        phone: phone,
      },
      errors: {
        400: `Phone is required.`,
        401: `Invalid OTP.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Request a magic link to be sent via email or WhatsApp.
   * <br/>
   * @returns any Magic link sent successfully.
   * @throws ApiError
   */
  public static postRequestMagicLink(identifier: string): CancelablePromise<any> {
    // identifier can be email or phone number
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/magic-link/request",
      body: { identifier },
      errors: {
        400: `Invalid input (missing email or phone).`,
        404: `User not found.`,
        500: `Internal server error.`,
      },
    });
  }

  /**
   * Verify the magic link token and exchange it for a real JWT.
   * <br/>
   * @returns any Returns a valid JWT session token.
   * @throws ApiError
   */
  public static postVerifyMagicLink(token: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/user/magic-link/verify",
      body: { token },
      errors: {
        400: `Invalid or expired magic link token.`,
        401: `Unauthorized.`,
        500: `Internal server error.`,
      },
    });
  }
}
