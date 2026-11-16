import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface ServiceInvoice {
  id: number;
  invoice_number: string | null;
  bill_to_name: string | null;
  billing_address: string | null;
  sold_by: string | null;
  seller_address: string | null;
  payment_transaction_id: string | null;
  vendor_name: string | null;
  purchase_order_number: string | null;
  invoice_date: string | null;
  invoice_time: string | null;
  invoice_value: number | null;
  payment_mode: string | null;
  purchase_booking_due_date: string;
  purchase_booking_voucher_number: string | null;
  status: "Pending" | "Done";
  invoice_file_name: string;
  invoice_file_url: string;
  uploaded_by: number | null;
  uploaded_by_name: string | null;
  assigned_to: number | null;
  assigned_to_name: string | null;
  assigned_to_email: string | null;
  purchase_booked_by: number | null;
  purchase_booked_by_name: string | null;
  purchase_booked_at: string | null;
  created_at: string | null;
  extraction_message?: string | null;
  storage_message?: string | null;
}

export interface ServiceInvoicePurchaseOrder {
  order_number: string;
  vendor_name: string;
  item_names: string[];
}

export interface ServiceInvoiceUser {
  id: number;
  name: string | null;
  email: string | null;
}

export interface ServiceInvoiceMessage {
  id: number;
  invoice_id: number;
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  message: string;
  created_at: string;
}

export type ServiceInvoiceDetails = Pick<
  ServiceInvoice,
  | "invoice_number"
  | "bill_to_name"
  | "billing_address"
  | "sold_by"
  | "seller_address"
  | "payment_transaction_id"
  | "invoice_date"
  | "invoice_time"
  | "invoice_value"
  | "payment_mode"
>;

export class ServiceInvoiceService {
  public static getUsers(): CancelablePromise<ServiceInvoiceUser[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/service-invoice/users",
      errors: { 403: "Insufficient permissions", 500: "Internal Server Error" },
    });
  }

  public static getVendors(): CancelablePromise<string[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/service-invoice/vendors",
      errors: { 403: "Insufficient permissions", 500: "Internal Server Error" },
    });
  }

  public static getPurchaseOrders(
    vendorName: string,
  ): CancelablePromise<ServiceInvoicePurchaseOrder[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/service-invoice/purchase-orders",
      query: { vendor_name: vendorName },
      errors: {
        400: "A vendor name is required",
        403: "Insufficient permissions",
        500: "Internal Server Error",
      },
    });
  }

  public static getAll(): CancelablePromise<ServiceInvoice[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/service-invoice/all",
      errors: { 403: "Insufficient permissions", 500: "Internal Server Error" },
    });
  }

  public static create(
    file: File,
    purchaseBookingDueDate: string,
    vendorName: string,
    purchaseOrderNumber: string,
  ): CancelablePromise<ServiceInvoice> {
    const formData = new FormData();
    formData.append("invoice", file);
    formData.append("purchase_booking_due_date", purchaseBookingDueDate);
    formData.append("vendor_name", vendorName);
    formData.append("purchase_order_number", purchaseOrderNumber);
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/service-invoice/create",
      body: formData,
      errors: {
        400: "Invalid invoice or purchase booking due date",
        403: "Insufficient permissions",
        413: "Invoice file is too large",
        500: "Failed to save invoice",
      },
    });
  }

  public static update(
    id: number,
    data: Partial<ServiceInvoiceDetails> & {
      assigned_to?: number | null;
      purchase_booking_due_date?: string;
      status?: "Done";
      purchase_booking_voucher_number?: string;
    },
  ): CancelablePromise<ServiceInvoice> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/service-invoice/${id}`,
      body: data,
      errors: {
        400: "Invalid invoice update",
        403: "Insufficient permissions",
        404: "Service invoice not found",
        500: "Failed to update invoice",
      },
    });
  }

  public static getMessages(
    id: number,
  ): CancelablePromise<ServiceInvoiceMessage[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/service-invoice/${id}/messages`,
      errors: {
        403: "Insufficient permissions",
        404: "Service invoice not found",
        500: "Failed to load invoice messages",
      },
    });
  }

  public static addMessage(
    id: number,
    message: string,
  ): CancelablePromise<{ message: ServiceInvoiceMessage; invoice: ServiceInvoice }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/service-invoice/${id}/messages`,
      body: { message },
      errors: {
        400: "Invalid message",
        403: "Insufficient permissions",
        404: "Service invoice not found",
        500: "Failed to post invoice message",
      },
    });
  }

  public static getFile(id: number): CancelablePromise<Blob> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/service-invoice/${id}/file`,
      errors: {
        403: "Insufficient permissions",
        404: "Invoice file not found",
        500: "Failed to open invoice",
      },
    });
  }

  public static delete(id: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/service-invoice/${id}`,
      errors: {
        403: "Insufficient permissions",
        404: "Service invoice not found",
        500: "Failed to delete invoice",
      },
    });
  }
}
