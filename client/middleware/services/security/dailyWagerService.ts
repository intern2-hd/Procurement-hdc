import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type DailyWorker = {
  id: number;
  name: string;
  mobile_number: string;
  is_daily: boolean;
};

export type WorkerAttendanceRecord = {
  id: number;
  worker_id: number;
  worker_name: string;
  mobile_number: string;
  is_daily: boolean;
  date: string | null;
  clock_in: string | null;
  clock_out: string | null;
};

export class DailyWagerService {
  public static getDailyWorkers(): CancelablePromise<{ workers: Array<DailyWorker> }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/daily-workers",
    });
  }

  public static getTodayEntries(): CancelablePromise<{ entries: Array<WorkerAttendanceRecord> }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/today",
    });
  }

  public static getHistory(page: number = 1, limit: string = "10", search: string = ""): CancelablePromise<{ entries: Array<WorkerAttendanceRecord>, total: number, page: number, limit: string }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/history",
      query: { page, limit, search }
    });
  }

  public static editWorker(workerId: number, data: { name?: string; mobile_number?: string }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/security/daily-wager/worker/${workerId}`,
      body: data,
    });
  }

  public static deleteWorker(workerId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/security/daily-wager/worker/${workerId}`,
    });
  }

  public static deleteHistory(attendanceId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/security/daily-wager/history/${attendanceId}`,
    });
  }

  public static editHistory(attendanceId: number, data: { date?: string; clock_in_time?: string; clock_out_time?: string; worker_name?: string; mobile_number?: string }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/security/daily-wager/history/${attendanceId}`,
      body: data,
    });
  }

  public static addWorker(data: { name: string; mobile_number: string; add_to_daily: boolean }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/security/daily-wager/add-worker",
      body: data,
    });
  }

  public static clockIn(data: { worker_id?: number; name?: string; mobile_number?: string }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/security/daily-wager/clock-in",
      body: data,
    });
  }

  public static clockOut(attendanceId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/security/daily-wager/clock-out/${attendanceId}`,
    });
  }
}
