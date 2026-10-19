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
  is_night_shift?: boolean;
};

export type BatchAttendanceEntry = {
  date: string; // YYYY-MM-DD
  clock_in_time: string; // HH:MM (24h)
  clock_out_time: string; // HH:MM (24h)
  is_night_shift?: boolean;
};

export type BatchAttendancePayload = {
  worker_id?: number;
  name?: string;
  mobile_number?: string;
  entries: BatchAttendanceEntry[];
};

export type MonthlyReportEntry = {
  id: number;
  worker_id: number;
  worker_name: string;
  mobile_number: string;
  is_daily: boolean;
  date: string;
  day_of_week: string;
  clock_in: string | null;
  clock_out: string | null;
  clock_in_time: string;
  clock_out_time: string;
  total_hours: number;
  status: string;
  is_night_shift?: boolean;
  shift_type?: string;
};

export type MonthlyReportWorkerSummary = {
  worker_id: number;
  worker_name: string;
  mobile_number: string;
  is_daily: boolean;
  total_days: number;
  total_hours: number;
  avg_hours_per_day: number;
};

export type MonthlyReportResponse = {
  month: number;
  year: number;
  total_entries: number;
  entries: MonthlyReportEntry[];
  summary: MonthlyReportWorkerSummary[];
};

export type BatchAttendanceEntry = {
  date: string; // YYYY-MM-DD
  clock_in_time: string; // HH:MM (24h)
  clock_out_time: string; // HH:MM (24h)
};

export type BatchAttendancePayload = {
  worker_id?: number;
  name?: string;
  mobile_number?: string;
  entries: BatchAttendanceEntry[];
};

export type MonthlyReportEntry = {
  id: number;
  worker_id: number;
  worker_name: string;
  mobile_number: string;
  is_daily: boolean;
  date: string;
  day_of_week: string;
  clock_in: string | null;
  clock_out: string | null;
  clock_in_time: string;
  clock_out_time: string;
  total_hours: number;
  status: string;
};

export type MonthlyReportWorkerSummary = {
  worker_id: number;
  worker_name: string;
  mobile_number: string;
  is_daily: boolean;
  total_days: number;
  total_hours: number;
  avg_hours_per_day: number;
};

export type MonthlyReportResponse = {
  month: number;
  year: number;
  total_entries: number;
  entries: MonthlyReportEntry[];
  summary: MonthlyReportWorkerSummary[];
};

export class DailyWagerService {
  public static getDailyWorkers(): CancelablePromise<{ workers: Array<DailyWorker> }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/daily-workers",
    });
  }

  public static getAllWorkers(): CancelablePromise<{ workers: Array<DailyWorker> }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/all-workers",
    });
  }

  public static getTodayEntries(): CancelablePromise<{ entries: Array<WorkerAttendanceRecord> }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/today",
    });
  }

  public static getHistory(
    page: number = 1,
    limit: string = "10",
    search: string = "",
    month?: string,
    year?: string
  ): CancelablePromise<{ entries: Array<WorkerAttendanceRecord>; total: number; page: number; limit: string }> {
    const query: Record<string, any> = { page, limit, search };
    if (month && month !== "all") query.month = month;
    if (year && year !== "all") query.year = year;
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/history",
      query,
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

  public static editHistory(attendanceId: number, data: { date?: string; clock_in_time?: string; clock_out_time?: string; worker_name?: string; mobile_number?: string; is_night_shift?: boolean }): CancelablePromise<any> {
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

  public static batchAttendance(data: BatchAttendancePayload): CancelablePromise<{
    message: string;
    saved_count: number;
    worker_id: number;
    worker_name: string;
  }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/security/daily-wager/batch-attendance",
      body: data,
    });
  }

  public static getMonthlyReport(
    month: number,
    year: number,
    workerId?: number
  ): CancelablePromise<MonthlyReportResponse> {
    const query: Record<string, any> = { month, year };
    if (workerId) query.worker_id = workerId;
    return __request(OpenAPI, {
      method: "GET",
      url: "/security/daily-wager/monthly-report",
      query,
    });
  }
}

