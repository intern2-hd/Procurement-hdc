import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface WorkerWorkType {
  id: number;
  name: string;
  code: string;
  description?: string;
  is_active: boolean;
}

export interface WorkerAttendanceSummary {
  date: string;
  total_workers: number;
  present_workers: number;
  absent_workers: number;
  currently_working: number;
}

export interface WorkerWithAttendance {
  id: number;
  name: string;
  mobile_number?: string;
  is_daily: boolean;
  is_present: boolean;
  attendance_status: "PRESENT" | "CLOCKED_OUT" | "ABSENT";
  clock_in?: string;
  clock_out?: string;
  active_task_count: number;
  is_currently_working: boolean;
  active_tasks: Array<{
    task_id: number;
    task_no: string;
    task_name: string;
    group_id: number;
    group_name: string;
    group_status: string;
    work_type?: string;
    is_leader: boolean;
  }>;
}

export interface TicketSkuItem {
  sku_id: number;
  sku_code: string;
  sku_name: string;
  sku_image?: string;
  ticket_qty: number;
  already_planned_qty: number;
  remaining_qty: number;
}

export interface TicketWithSkus {
  ticket_id: number;
  project_name: string;
  ticket_type: string;
  status: string;
  total_qty: number;
  target_date?: string;
  skus: TicketSkuItem[];
}

export interface TaskGroupSkuItem {
  id: number;
  task_worker_group_id: number;
  daily_task_sku_id: number;
  sku_id: number;
  sku_code?: string;
  sku_name?: string;
  sku_image?: string;
  uom?: string;
  planned_qty: number;
  completed_qty: number;
  started_at?: string;
  completed_at?: string;
  lead_time_seconds?: number;
  remarks?: string;
}

export interface TaskWorkerGroupItem {
  id: number;
  daily_task_id: number;
  group_name: string;
  leader_worker_id: number;
  leader_name?: string;
  leader_mobile?: string;
  status: string;
  started_at?: string;
  completed_at?: string;
  duration_seconds?: number;
  remarks?: string;
  workers: Array<{
    id: number;
    worker_id: number;
    worker_name?: string;
    mobile_number?: string;
    is_leader: boolean;
    joined_at?: string;
    left_at?: string;
    has_left?: boolean;
    worked_seconds?: number;
    worked_minutes?: number;
  }>;
  group_skus: TaskGroupSkuItem[];
  worker_count: number;
}

export interface DailyTaskDetail {
  id: number;
  task_no: string;
  date: string;
  is_rolled_over?: boolean;
  rolled_over_days?: number;
  task_name: string;
  ticket_id: number;
  ticket_name: string;
  work_type_id: number;
  work_type_name?: string;
  work_type_code?: string;
  status: string;
  created_by: number;
  created_by_name?: string;
  created_at: string;
  approved_by?: number;
  approved_by_name?: string;
  approved_at?: string;
  rejection_remarks?: string;
  remarks?: string;
  total_planned_qty: number;
  total_completed_qty: number;
  skus: Array<{
    id: number;
    sku_id: number;
    sku_code?: string;
    sku_name?: string;
    sku_image?: string;
    planned_qty: number;
    completed_qty: number;
    status: string;
  }>;
  groups: TaskWorkerGroupItem[];
  activity_logs?: Array<{
    id: number;
    actor_name?: string;
    event_type: string;
    timestamp: string;
    old_status?: string;
    new_status?: string;
    remarks?: string;
  }>;
}

export interface ApprovalCard {
  task_id: number;
  task_no: string;
  task_name: string;
  ticket_id: number;
  ticket_name: string;
  work_type?: string;
  work_type_code?: string;
  group_id: number;
  group_name: string;
  group_status: string;
  leader_name?: string;
  leader_mobile?: string;
  worker_count: number;
  started_at?: string;
  completed_at?: string;
  duration_seconds?: number;
  duration_formatted?: string;
  planned_qty: number;
  completed_qty: number;
  variance_qty: number;
  remarks?: string;
  skus: TaskGroupSkuItem[];
}

export interface DashboardSummaryData {
  date: string;
  workers: {
    total: number;
    present: number;
    absent: number;
    currently_working: number;
  };
  tasks: {
    DRAFT: number;
    ASSIGNED: number;
    IN_PROGRESS: number;
    COMPLETED: number;
    PENDING_APPROVAL: number;
    APPROVED: number;
    REJECTED: number;
    CANCELLED: number;
  };
  rolled_over_tasks_count?: number;
  production: {
    total_planned_qty: number;
    total_completed_qty: number;
    completion_percentage: number;
  };
  lead_time_highlights: Array<{
    work_type: string;
    completed_groups_count: number;
    avg_duration_minutes: number;
  }>;
}

export class TaskService {
  // ============================================================================
  // MASTER WORK TYPES
  // ============================================================================
  public static getWorkTypes(includeInactive: boolean = false): CancelablePromise<{ success: boolean; data: WorkerWorkType[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/work-types",
      query: { include_inactive: includeInactive },
    });
  }

  public static createWorkType(data: { name: string; code: string; description?: string }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/work-types",
      body: data,
    });
  }

  // ============================================================================
  // DAILY WORKERS & ATTENDANCE
  // ============================================================================
  public static getWorkersAttendance(date?: string): CancelablePromise<{ success: boolean; summary: WorkerAttendanceSummary; data: WorkerWithAttendance[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/workers-attendance",
      query: date ? { date } : {},
    });
  }

  public static getAvailableWorkers(date?: string): CancelablePromise<{ success: boolean; data: any[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/available-workers",
      query: date ? { date } : {},
    });
  }

  // ============================================================================
  // TICKETS & SKUS FOR TASK ALLOCATION
  // ============================================================================
  public static getTicketsWithSkus(search?: string, ticketType?: string): CancelablePromise<any> {
    const query: Record<string, any> = {};
    if (search && search !== "undefined") query.search = search;
    if (ticketType && ticketType !== "undefined") query.ticket_type = ticketType;
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/tickets-with-skus",
      query,
    });
  }

  // ============================================================================
  // DAILY TASKS CRUD
  // ============================================================================
  public static getDailyTasks(params?: {
    date?: string;
    status?: string;
    work_type_id?: number;
    ticket_id?: number;
    search?: string;
  }): CancelablePromise<any> {
    const query: Record<string, any> = {};
    if (params?.date && params.date !== "undefined") query.date = params.date;
    if (params?.status && params.status !== "ALL" && params.status !== "undefined") query.status = params.status;
    if (params?.work_type_id) query.work_type_id = params.work_type_id;
    if (params?.ticket_id) query.ticket_id = params.ticket_id;
    if (params?.search && params.search !== "undefined") query.search = params.search;
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/daily-tasks",
      query,
    });
  }

  public static getDailyTaskById(id: number): CancelablePromise<{ success: boolean; data: DailyTaskDetail }> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/task-management/daily-tasks/${id}`,
    });
  }

  public static createDailyTask(payload: {
    date: string;
    task_name: string;
    ticket_id: number;
    work_type_id: number;
    remarks?: string;
    skus: Array<{ sku_id: number; planned_qty: number; remarks?: string }>;
    groups: Array<{
      group_name: string;
      leader_worker_id: number;
      worker_ids: number[];
      sku_allocations: Array<{ sku_id: number; planned_qty: number; remarks?: string }>;
      remarks?: string;
    }>;
  }): CancelablePromise<{ success: boolean; message: string; data: DailyTaskDetail }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/daily-tasks",
      body: payload,
    });
  }

  public static updateDailyTask(id: number, data: { task_name?: string; remarks?: string }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/daily-tasks/${id}`,
      body: data,
    });
  }

  public static editDailyTaskFull(id: number, payload: {
    task_name?: string;
    remarks?: string;
    skus?: Array<{ sku_id: number; planned_qty: number; remarks?: string }>;
    groups?: Array<{
      group_id?: number;
      group_name: string;
      leader_worker_id: number;
      worker_ids: number[];
      sku_allocations: Array<{ sku_id: number; planned_qty: number }>;
    }>;
  }): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/daily-tasks/${id}/edit-full`,
      body: payload,
    });
  }

  public static cancelDailyTask(id: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/task-management/daily-tasks/${id}`,
    });
  }

  // ============================================================================
  // GROUP LEADER WORKFLOW (MOBILE)
  // ============================================================================
  public static getLeaderGroups(workerId?: number, date?: string): CancelablePromise<{ success: boolean; data: any[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/leader/groups",
      query: { worker_id: workerId, date },
    });
  }

  public static leaderStartTask(payload: {
    task_worker_group_id: number;
    leader_worker_id?: number;
    remarks?: string;
  }): CancelablePromise<{ success: boolean; message: string; data: any }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/leader/start-task",
      body: payload,
    });
  }

  public static leaderPauseTask(payload: {
    task_worker_group_id: number;
    leader_worker_id?: number;
    remarks?: string;
    pause_reason?: string;
  }): CancelablePromise<{ success: boolean; message: string; data: any }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/leader/pause-task",
      body: payload,
    });
  }

  public static leaderResumeTask(payload: {
    task_worker_group_id: number;
    leader_worker_id?: number;
    remarks?: string;
  }): CancelablePromise<{ success: boolean; message: string; data: any }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/leader/resume-task",
      body: payload,
    });
  }

  public static leaderCompleteTask(payload: {
    task_worker_group_id: number;
    leader_worker_id?: number;
    sku_completions: Array<{
      task_group_sku_id: number;
      completed_qty: number;
      remarks?: string;
    }>;
    remarks?: string;
    allow_overproduction?: boolean;
  }): CancelablePromise<{ success: boolean; message: string; data: any }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/leader/complete-task",
      body: payload,
    });
  }

  public static leaderMemberLeft(payload: {
    task_worker_group_id: number;
    worker_id: number;
    remarks?: string;
  }): CancelablePromise<{ success: boolean; message: string; data: any }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/leader/member-left",
      body: payload,
    });
  }

  // ============================================================================
  // APPROVAL WORKFLOW
  // ============================================================================
  public static getPendingApprovals(): CancelablePromise<{ success: boolean; count: number; data: ApprovalCard[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/pending-approvals",
    });
  }

  public static approveDailyTask(id: number, remarks?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/daily-tasks/${id}/approve`,
      body: { remarks },
    });
  }

  public static rejectDailyTask(id: number, rejectionRemarks: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/daily-tasks/${id}/reject`,
      body: { rejection_remarks: rejectionRemarks },
    });
  }

  public static reopenDailyTask(id: number, remarks?: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/daily-tasks/${id}/reopen`,
      body: { remarks },
    });
  }

  // ============================================================================
  // DASHBOARD & LEAD TIME
  // ============================================================================
  public static getDashboardSummary(date?: string): CancelablePromise<{ success: boolean; date: string; workers: any; tasks: any; production: any; lead_time_highlights: any[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/dashboard-summary",
      query: date ? { date } : {},
    });
  }

  public static getLeadTimeReport(params?: {
    from_date?: string;
    to_date?: string;
    work_type_id?: number;
    sku_id?: number;
  }): CancelablePromise<{ success: boolean; count: number; data: any[] }> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/lead-time-report",
      query: params,
    });
  }

  // ============================================================================
  // LEGACY METHODS (Kept for backwards compatibility)
  // ============================================================================
  public static getPendingSkus(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/pending-skus",
    });
  }

  public static getTasks(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/task-management/",
    });
  }

  public static createTask(data: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/task-management/",
      body: data,
    });
  }

  public static updateTaskQty(taskId: number, completedQty: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/update-qty`,
      body: { completed_qty: completedQty },
    });
  }

  public static sendToApprove(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/send-to-approve`,
    });
  }

  public static approveTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/approve`,
    });
  }

  public static rejectTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/task-management/${taskId}/reject`,
    });
  }
}
