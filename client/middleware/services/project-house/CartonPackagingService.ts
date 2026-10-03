/**
 * CartonPackagingService.ts
 * -------------------------
 * Typed client for the universal /project/carton API.
 * Works for Blinkit, Hamleys, Amazon-FBA, and offline channels.
 */

import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

// ─── Shared types ─────────────────────────────────────────────────────────────

/** A normalised PO item, regardless of source channel. */
export interface CartonItem {
  /** Source row id (BlinkitFileItem.id / HamleysFileItem.id / TicketSku.id) */
  id: number;
  sku_id: number | null;
  sku_name: string;
  /** TicketSku.id — required when creating a carton */
  ticket_sku_id: number | null;
  /** PO qty for this SKU */
  qty: number;
  barcode: string | null;
  item_code: string | null;
  mrp: number | null;
}

/** A single item inside a generated carton. */
export interface CartonLineItem {
  id: number;
  ticket_sku_id: number;
  qty: number;
  sku_name: string | null;
  product_name: string;
  mrp: number | string;
  barcode: string;
  item_code: string;
}

/** A generated carton (box). */
export interface Carton {
  id: number;
  barcode: string;
  is_scanned: boolean;
  scanned_at: string | null;
  created_at: string;
  items: CartonLineItem[];
}

/** Payload item when creating a carton. */
export interface CartonCreateItem {
  ticket_sku_id: number | null;
  sku_id: number | null;
  qty: number;
}

// ─── Supported channel strings ─────────────────────────────────────────────────

export type CartonChannel =
  | "blinkit"
  | "swiggy"
  | "hamleys"
  | "hamleys-stores"
  | "amazon-fba"
  | "broadway"
  | "offline"
  | "generic";

// ─── Service class ─────────────────────────────────────────────────────────────

export class CartonPackagingService {
  /**
   * Fetch the normalised PO item list for any channel.
   * GET /project/carton/items/<ticket_id>?channel=<channel>
   */
  static getItems(
    ticketId: number,
    channel: CartonChannel
  ): CancelablePromise<{ items: CartonItem[]; channel: string }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/carton/items/${ticketId}`,
      query: { channel },
      errors: {
        404: "Ticket not found",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Fetch all cartons generated for a ticket.
   * GET /project/carton/cartons/<ticket_id>
   */
  static getCartons(ticketId: number): CancelablePromise<{ data: Carton[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/carton/cartons/${ticketId}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Create a new carton.
   * POST /project/carton/cartons/<ticket_id>
   */
  static createCarton(
    ticketId: number,
    items: CartonCreateItem[],
    channel: CartonChannel
  ): CancelablePromise<{ message: string; barcode: string; carton_id: number }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/carton/cartons/${ticketId}`,
      body: { items, channel },
      errors: {
        400: "Bad Request",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Mark a carton as scanned.
   * POST /project/carton/scan/<ticket_id>
   */
  static scanCarton(
    ticketId: number,
    barcode: string
  ): CancelablePromise<{ message: string; barcode?: string; carton_id?: number; is_duplicate?: boolean }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/carton/scan/${ticketId}`,
      body: { barcode },
      errors: {
        400: "Already scanned",
        404: "Invalid barcode",
        500: "Internal Server Error",
      },
    });
  }

  /**
   * Delete a carton (admin only).
   * DELETE /project/carton/cartons/delete/<carton_id>
   */
  static deleteCarton(cartonId: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/carton/cartons/delete/${cartonId}`,
      errors: {
        404: "Carton not found",
        500: "Internal Server Error",
      },
    });
  }
}
