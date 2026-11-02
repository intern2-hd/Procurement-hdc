import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface StartSessionPayload {
  gate_entry_id: number;
  sku_id: number;
}

export interface UpdateQtyPayload {
  passed_qty: number;
  failed_qty: number;
}

export class QCWorkerService {
  public static startSession(
    payload: StartSessionPayload
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/gate-entry/qc/worker/start-session",
      body: payload,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static pauseSession(
    sessionId: number,
    payload?: UpdateQtyPayload
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/worker/pause-session/${sessionId}`,
      body: payload,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static resumeSession(
    sessionId: number
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/worker/resume-session/${sessionId}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static updateQty(
    sessionId: number,
    payload: UpdateQtyPayload
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/worker/update-qty/${sessionId}`,
      body: payload,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static completeSession(
    sessionId: number
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/procurement/gate-entry/qc/worker/complete-session/${sessionId}`,
      errors: {
        500: "Internal Server Error",
      },
    });
  }

  public static getCurrentSession(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/gate-entry/qc/worker/current-session",
      errors: {
        500: "Internal Server Error",
      },
    });
  }
}
