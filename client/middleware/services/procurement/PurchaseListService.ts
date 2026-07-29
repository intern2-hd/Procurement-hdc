import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class PurchaseListService {
  public static createList(body: {
    type: string;
    reason: string;
    location: string;
    department: string;
    items: Array<{ sku: string; qty: number }>;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/purchase-list/create",
      body: body,
      errors: {
        400: "Invalid Metadata",
        500: "Internal Server Error",
      },
    });
  }

  public static updateList(
    id: number,
    body: {
      type: string;
      reason: string;
      location: string;
      department: string;
      items: Array<{ sku: string; qty: number }>;
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/purchase-list/update/${id}`,
      body: body,
      errors: {
        400: "Invalid Metadata or Status",
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static getAllLists(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/purchase-list/all",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getPaginatedLists(tab: string = 'pending', page: number = 1, limit: number = 10, review_filter: string = 'all'): CancelablePromise<{ lists: any[], pagination: any, tabCounts: any }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/purchase-list/paginated",
      query: {
        tab: tab,
        page: page,
        limit: limit,
        review_filter: review_filter
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static canCreateList(): CancelablePromise<{ can_create: boolean; blocking_lists: Array<{ id: number; title: string; deadline: string; status: string }> }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/purchase-list/can-create",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getListDetails(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/purchase-list/${id}`,
      errors: {
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static approveList(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/purchase-list/approve/${id}`,
      errors: {
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static extendDeadline(id: number, deadline: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/purchase-list/${id}/deadline`,
      body: { deadline },
      errors: {
        400: "Invalid Request",
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static generateToken(
    id: number,
  ): CancelablePromise<{ token: string; expires_at: string }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/purchase-list/generate-token/${id}`,
      errors: {
        400: "Invalid Status",
        500: "Internal Server Error",
      },
    });
  }

  public static getShoppingList(token: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/purchase-list/shop/${token}`,
      errors: {
        401: "Invalid/Expired Token",
        500: "Internal Server Error",
      },
    });
  }

  public static recordTransaction(
    token: string,
    body: {
      vendor_id?: number;
      is_provisional: boolean;
      vendor_name?: string;
      shop_name?: string;
      phone_number?: string;
      items: Array<{
        list_item_id: number;
        qty: number;
        rate: number;
        vendor_uom?: string;
      }>;
    },
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/purchase-list/shop/${token}/transaction`,
      body: body,
      errors: {
        401: "Invalid/Expired Token",
        500: "Internal Server Error",
      },
    });
  }

  public static getVendors(): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/purchase-list/vendors",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getVendorUoms(): CancelablePromise<string[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/purchase-list/vendor-uom/list",
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getTransactions(id: number): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/purchase-list/list/${id}/transactions`,
      errors: {
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static editTransaction(
    transactionId: number,
    data: any,
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/purchase-list/transaction/${transactionId}`,
      body: data,
      errors: {
        400: "Invalid Request",
        404: "Transaction Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static raisePRs(body: {
    transaction_ids: number[];
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/purchase-list/transaction/raise-prs`,
      body: body,
      errors: {
        400: "Invalid Request",
        500: "Internal Server Error",
      },
    });
  }

  public static getReviewedItems(
    purchaseListId: number,
    vendorId: number,
  ): CancelablePromise<any[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/purchase-list/reviewed-items`,
      query: {
        purchase_list_id: purchaseListId,
        vendor_id: vendorId,
      },
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static completeList(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/purchase-list/complete/${id}`,
      errors: {
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static getLifecycle(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/purchase-list/list/${id}/lifecycle`,
      errors: {
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }

  public static getSLA(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/purchase-list/list/${id}/sla`,
      errors: {
        404: "List Not Found",
        500: "Internal Server Error",
      },
    });
  }
}
