import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type NpdTaskType =
  | "Procurement"
  | "Production"
  | "Marketing"
  | "Creative"
  | "General";

export interface NpdTaskTemplateTaskItem {
  id: string;
  task_details: string;
  task_type: NpdTaskType;
  default_owner_id?: number | null;
  default_owner_name?: string | null;
  default_owner_email?: string | null;
  channel?: string | null;
  collection_part?: string | null;
  days_offset?: number;
  deadline_anchor?: "from_start" | "before_ticket_deadline" | "fixed_date";
  default_target_deadline?: string | null;
  stage_order?: number;
  is_active?: boolean;
}

export interface NpdTaskTemplateItem {
  id: number;
  name: string;
  channel?: string | null;
  collection?: string | null;
  description?: string | null;
  status: "Draft" | "Published" | "Archived";
  tasks: NpdTaskTemplateTaskItem[];
  task_count?: number;
  is_active: boolean;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at?: string | null;
  updated_by?: number | null;
  updated_by_name?: string | null;
  updated_at?: string | null;
}

export interface NpdTaskTemplateMeta {
  channels: string[];
  collections: string[];
  users: Array<{ id: number; name: string; email: string; role: number }>;
}

export class NpdTaskTemplateServices {
  public static getMeta(): CancelablePromise<NpdTaskTemplateMeta> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/npd-task-templates/meta",
      errors: { 500: "Internal server error" },
    });
  }

  public static getAllTemplates(params?: {
    status?: string;
    channel?: string;
    collection?: string;
    q?: string;
  }): CancelablePromise<NpdTaskTemplateItem[]> {
    const queryParts: string[] = [];
    if (params?.status) queryParts.push(`status=${encodeURIComponent(params.status)}`);
    if (params?.channel) queryParts.push(`channel=${encodeURIComponent(params.channel)}`);
    if (params?.collection) queryParts.push(`collection=${encodeURIComponent(params.collection)}`);
    if (params?.q) queryParts.push(`q=${encodeURIComponent(params.q)}`);
    const qs = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";

    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-task-templates/all${qs}`,
      errors: { 500: "Internal server error" },
    });
  }

  public static getTemplateById(templateId: number): CancelablePromise<NpdTaskTemplateItem> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-task-templates/${templateId}`,
      errors: { 404: "Template not found", 500: "Internal server error" },
    });
  }

  public static createTemplate(data: {
    name: string;
    channel?: string | null;
    collection?: string | null;
    description?: string | null;
    status?: "Draft" | "Published" | "Archived";
    tasks: Partial<NpdTaskTemplateTaskItem>[];
  }): CancelablePromise<{ message: string; data: NpdTaskTemplateItem }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/npd-task-templates/create",
      body: data,
      errors: { 400: "Invalid input", 500: "Internal server error" },
    });
  }

  public static updateTemplate(
    templateId: number,
    data: Partial<{
      name: string;
      channel: string | null;
      collection: string | null;
      description: string | null;
      status: "Draft" | "Published" | "Archived";
      tasks: Partial<NpdTaskTemplateTaskItem>[];
    }>
  ): CancelablePromise<{ message: string; data: NpdTaskTemplateItem }> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/npd-task-templates/${templateId}`,
      body: data,
      errors: { 400: "Invalid input", 404: "Not found", 500: "Internal server error" },
    });
  }

  public static duplicateTemplate(
    templateId: number
  ): CancelablePromise<{ message: string; data: NpdTaskTemplateItem }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-task-templates/${templateId}/duplicate`,
      errors: { 404: "Not found", 500: "Internal server error" },
    });
  }

  public static addTaskToTemplate(
    templateId: number,
    data: Partial<NpdTaskTemplateTaskItem>
  ): CancelablePromise<{ message: string; added: boolean; data: NpdTaskTemplateItem }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/npd-task-templates/${templateId}/add-task`,
      body: data,
      errors: { 400: "Invalid input", 404: "Not found", 500: "Internal server error" },
    });
  }

  public static deleteTemplate(templateId: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/npd-task-templates/${templateId}`,
      errors: { 404: "Not found", 500: "Internal server error" },
    });
  }
}
