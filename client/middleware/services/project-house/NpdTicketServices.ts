import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type CreateNpdTicketPayload = {
  project_name: string;
  deadline: string;
  remarks?: string;
  collection?: string;
  main_product_id?: number;
};

export type UpdateNpdTicketPayload = {
  status?: string;
  revised_deadline?: string;
  remarks?: string;
  collection?: string;
  main_product_id?: number;
};

export class NpdTicketServices {
  public static createNpdTicket(body: CreateNpdTicketPayload): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/npd-ticket/create",
      body: body,
      errors: {
        400: "Invalid input or missing fields",
        500: "Internal server error",
      },
    });
  }

  public static getAllNpdTickets(): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/npd-ticket/all",
      errors: {
        500: "Internal server error",
      },
    });
  }

  public static getNpdTicketDetails(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/details/${ticketId}`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static approveNpdTicket(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/approve/${ticketId}`,
      errors: {
        403: "Unauthorized to approve",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static rejectNpdTicket(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/reject/${ticketId}`,
      errors: {
        403: "Unauthorized to reject",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static approveMoodboard(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/approve-moodboard/${ticketId}`,
      errors: {
        403: "Unauthorized to approve",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static rejectMoodboard(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/reject-moodboard/${ticketId}`,
      errors: {
        403: "Unauthorized to reject",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static updateNpdTicket(
    ticketId: number,
    body: UpdateNpdTicketPayload
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/npd-ticket/update/${ticketId}`,
      body: body,
      errors: {
        403: "Unauthorized to update",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static uploadAttachment(ticketId: number, file: File): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/upload-attachment/${ticketId}`,
      formData: {
        file: file
      },
      errors: {
        400: "Invalid file or error uploading",
        403: "Only ticket owner can upload",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static deleteAttachment(attachmentId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/npd-ticket/delete-attachment/${attachmentId}`,
      errors: {
        403: "Unauthorized to delete",
        404: "Attachment not found",
        500: "Internal server error",
      },
    });
  }

  public static getCreativeBrief(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/creative-brief/${ticketId}`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static createOrUpdateCreativeBrief(ticketId: number, data: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/creative-brief/${ticketId}`,
      body: data,
      errors: {
        400: "Invalid input or missing fields",
        403: "Unauthorized to edit",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  // -------------------------------------------------------------
  // TASK TRACKING & PROGRESS
  // -------------------------------------------------------------

  public static getTasks(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/tasks/${ticketId}`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static createTask(
    ticketId: number,
    data: {
      task_details: string;
      owner_id: number;
      deadline: string;
      task_type?: string;
      designated_manager_id?: number;
      stage_order?: number;
      reference_images?: any[];
      channel?: string | null;
      collection_part?: string | null;
      template_id?: number | null;
      sync_to_template_id?: number | null;
      linked_skus?: Array<{ product_id?: number | null; sku: string; name?: string; type?: string | null }>;
      also_link_to_ticket_ids?: number[];
      sync_linked_status?: boolean;
    }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${ticketId}/create`,
      body: data,
      errors: {
        400: "Invalid input or missing fields",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static updateTask(
    taskId: number,
    data: {
      task_details?: string;
      owner_id?: number;
      designated_manager_id?: number;
      deadline?: string;
      revised_deadline?: string;
      status?: string;
      task_type?: string;
      stage_order?: number;
      reference_images?: any[];
      channel?: string | null;
      collection_part?: string | null;
      linked_skus?: Array<{ product_id?: number | null; sku: string; name?: string; type?: string | null }>;
      sync_linked_status?: boolean;
    }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/npd-ticket/tasks/${taskId}/update`,
      body: data,
      errors: {
        404: "Task not found",
        500: "Internal server error",
      },
    });
  }

  public static applyTaskTemplate(
    ticketId: number,
    data: {
      template_id: number;
      selected_item_ids?: string[];
      deadline_mode?: "offset_from_today" | "offset_before_ticket" | "use_excel_dates";
      override_channel?: string | null;
      skip_duplicates?: boolean;
      send_notifications?: boolean;
    }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${ticketId}/apply-template`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket or Template not found",
        500: "Internal server error",
      },
    });
  }

  public static bulkCreateTasks(
    ticketId: number,
    data: {
      tasks: Array<{
        task_details: string;
        task_type?: string;
        owner_id: number;
        deadline?: string;
        days_offset?: number;
        channel?: string | null;
        collection_part?: string | null;
        stage_order?: number;
      }>;
      also_save_to_template_id?: number | null;
      create_new_template_name?: string | null;
      new_template_channel?: string | null;
      new_template_collection?: string | null;
    }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${ticketId}/bulk-create`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static addTaskToTemplate(
    taskId: number,
    data: { template_id: number; days_offset?: number }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${taskId}/add-to-template`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Task or Template not found",
        500: "Internal server error",
      },
    });
  }

  public static linkTasksFromTicket(
    ticketId: number,
    data: {
      source_ticket_id: number;
      source_task_ids: number[];
      link_mode: "sync" | "copy";
      skip_duplicates?: boolean;
    }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${ticketId}/link-from-ticket`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket or tasks not found",
        500: "Internal server error",
      },
    });
  }

  public static linkTaskToTickets(
    taskId: number,
    data: { target_ticket_ids: number[]; sync_status: boolean }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${taskId}/link-to-tickets`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Task or target tickets not found",
        500: "Internal server error",
      },
    });
  }

  public static uploadTaskReferenceImage(
    ticketId: number,
    formData: FormData
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${ticketId}/upload-reference-image`,
      body: formData,
      errors: {
        400: "Failed to upload image",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static uploadCreativeBriefReferenceImage(
    ticketId: number,
    formData: FormData
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/creative-brief/${ticketId}/upload-reference-image`,
      body: formData,
      errors: {
        400: "Failed to upload reference image",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static deleteTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/npd-ticket/tasks/${taskId}`,
      errors: {
        403: "Unauthorized",
        404: "Task not found",
        500: "Internal server error",
      },
    });
  }

  public static addTaskRemark(taskId: number, remark: string): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${taskId}/remarks`,
      body: { remark },
      errors: {
        400: "Remark text is required",
        404: "Task not found",
        500: "Internal server error",
      },
    });
  }

  public static escalateTask(taskId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${taskId}/escalate`,
      errors: {
        404: "Task not found",
        500: "Internal server error",
      },
    });
  }

  public static prefillStandardTasks(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/tasks/${ticketId}/prefill-standard`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static getTicketProducts(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/products/${ticketId}`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static getCosting(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/costing/${ticketId}`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static saveCosting(ticketId: number, data: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/costing/${ticketId}`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static getMarginCalculator(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/margin-calculator/${ticketId}`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static saveMarginCalculator(ticketId: number, data: any): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/margin-calculator/${ticketId}`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static submitMarginCalculator(
    ticketId: number,
    data: { calculator_id?: string; submission_notes?: string; calculators?: any[] }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/margin-calculator/${ticketId}/submit`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static approveMarginCalculator(
    ticketId: number,
    data?: { calculator_id?: string; approval_remarks?: string }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/margin-calculator/${ticketId}/approve`,
      body: data || {},
      errors: {
        400: "Invalid status or input",
        403: "Unauthorized to approve margin calculator",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static rejectMarginCalculator(
    ticketId: number,
    data?: { calculator_id?: string; approval_remarks?: string }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/margin-calculator/${ticketId}/reject`,
      body: data || {},
      errors: {
        400: "Invalid status or input",
        403: "Unauthorized to reject margin calculator",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static sendTaskReminders(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/${ticketId}/send-task-reminders`,
      errors: {
        400: "Invalid request",
        403: "Unauthorized. Dev or Admin role required.",
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static getNpdSkusSupplyChainStatus(ticketId: number): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/${ticketId}/skus-supply-chain-status`,
      errors: {
        404: "Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static linkSkuToTicket(
    ticketId: number,
    data: { sku?: string; product_id?: number; link_bom_components?: boolean }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/${ticketId}/link-sku`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Product or Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static unlinkSkuFromTicket(
    ticketId: number,
    data: { sku?: string; product_id?: number; unlink_bom_components?: boolean }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/${ticketId}/unlink-sku`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Product or Ticket not found",
        500: "Internal server error",
      },
    });
  }

  public static getActiveProductionTickets(params?: {
    search?: string;
    all_active?: boolean;
  }): CancelablePromise<any> {
    const query: Record<string, string> = {};
    if (params?.search) query.search = params.search;
    if (params?.all_active) query.all_active = "1";
    const qs = new URLSearchParams(query).toString();
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-ticket/active-production-tickets${qs ? `?${qs}` : ""}`,
      errors: {
        403: "Unauthorized",
        500: "Internal server error",
      },
    });
  }

  public static pushSkusToProductionTicket(
    npdTicketId: number,
    data: {
      mode: "add_to_existing" | "create_new";
      skus: Array<{ sku_id: number; qty: number; uom?: string }>;
      target_ticket_id?: number;
      qty_mode?: "increment" | "set";
      project_name?: string;
      ticket_type?: string;
      assigned_department?: string;
      owner_id?: number;
      deadline_date?: string;
      location?: string;
      remarks?: string;
    }
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-ticket/${npdTicketId}/push-skus-to-ticket`,
      body: data,
      errors: {
        400: "Invalid input",
        404: "Ticket or SKU not found",
        500: "Internal server error",
      },
    });
  }
}



