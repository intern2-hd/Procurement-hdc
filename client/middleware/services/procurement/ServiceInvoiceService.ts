import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export const SERVICE_INVOICE_STATUSES = [
  "Invoice Uploaded",
  "Purchase Booking Complete",
  "Payment Complete",
] as const;

export type ServiceInvoiceStatus = (typeof SERVICE_INVOICE_STATUSES)[number];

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
  purchase_booking_voucher_number: string | null;
  payment_number: string | null;
  payment_utr: string | null;
  payment_amount: number | null;
  payment_date: string | null;
  purchase_booking_due_date: string;
  status: ServiceInvoiceStatus;
  invoice_file_name: string;
  assigned_to: number | null;
  assigned_to_name: string | null;
  purchase_booked_at: string | null;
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
}

export interface ServiceInvoiceMessage {
  id: number;
  invoice_id: number;
  user_id: number | null;
  user_name: string | null;
  message: string;
  created_at: string;
}

export class ServiceInvoiceService {
  public static getUsers(): CancelablePromise<ServiceInvoiceUser[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/service-invoice/users",
      errors: { 403: "Insufficient permissions", 500: "Internal Server Error" },
    });
  }

  public static getVendors(search?: string): CancelablePromise<string[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/service-invoice/vendors",
      query: search ? { search } : undefined,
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
    paymentDueDate: string,
    vendorName: string,
    purchaseOrderNumber: string,
    assignedTo?: number | null,
    status: ServiceInvoiceStatus = "Invoice Uploaded",
  ): CancelablePromise<ServiceInvoice> {
    const formData = new FormData();
    formData.append("invoice", file);
    formData.append("purchase_booking_due_date", paymentDueDate);
    formData.append("vendor_name", vendorName);
    formData.append("purchase_order_number", purchaseOrderNumber);
    formData.append("status", status);
    if (assignedTo !== undefined) {
      formData.append("assigned_to", assignedTo === null ? "" : String(assignedTo));
    }
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/service-invoice/create",
      body: formData,
      errors: {
        400: "Invalid invoice, status, or payment due date",
        403: "Insufficient permissions",
        413: "Invoice file is too large",
        500: "Failed to save invoice",
      },
    });
  }

  public static update(
    id: number,
    data: {
      assigned_to?: number | null;
      status?: ServiceInvoiceStatus;
      purchase_booking_voucher_number?: string | null;
      payment_number?: string | null;
      payment_utr?: string | null;
      payment_amount?: number | null;
      payment_date?: string | null;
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
    assignedTo?: number | null,
  ): CancelablePromise<{ message: ServiceInvoiceMessage; invoice: ServiceInvoice }> {
    const body: { message: string; assigned_to?: number | null } = { message };
    if (assignedTo !== undefined) body.assigned_to = assignedTo;
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/service-invoice/${id}/messages`,
      body,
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
