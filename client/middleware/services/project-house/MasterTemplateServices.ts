import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface MasterTemplateRow {
  id: string;
  name: string;
  type: "value" | "pct" | "calc" | "section";
  value?: string;
  formula?: string;
  fmt?: "num" | "pct";
}

export interface MasterTemplateItem {
  id: number;
  name: string;
  template_type: string;
  channel?: string | null;
  description?: string | null;
  status: "Draft" | "Published" | "Archived";
  rows: MasterTemplateRow[];
  is_active: boolean;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at?: string;
  updated_by?: number | null;
  updated_by_name?: string | null;
  updated_at?: string;
}

export interface CreateMasterTemplatePayload {
  name: string;
  template_type?: string;
  channel?: string;
  description?: string;
  status?: "Draft" | "Published";
  rows: MasterTemplateRow[];
}

export interface UpdateMasterTemplatePayload {
  name?: string;
  channel?: string;
  description?: string;
  status?: "Draft" | "Published" | "Archived";
  rows?: MasterTemplateRow[];
  is_active?: boolean;
}

export class MasterTemplateServices {
  public static getAllTemplates(params?: {
    type?: string;
    status?: string;
  }): CancelablePromise<MasterTemplateItem[]> {
    const queryParts: string[] = [];
    if (params?.type) queryParts.push(`type=${encodeURIComponent(params.type)}`);
    if (params?.status) queryParts.push(`status=${encodeURIComponent(params.status)}`);
    const qs = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";

    return __request(OpenAPI, {
      method: "GET",
      url: `/project/master-template/all${qs}`,
      errors: {
        500: "Internal server error",
      },
    });
  }

  public static getTemplateById(id: number): CancelablePromise<MasterTemplateItem> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/master-template/${id}`,
      errors: {
        404: "Template not found",
        500: "Internal server error",
      },
    });
  }

  public static createTemplate(
    body: CreateMasterTemplatePayload
  ): CancelablePromise<{ message: string; data: MasterTemplateItem }> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/master-template/create",
      body: body,
      errors: {
        400: "Invalid input or missing fields",
        500: "Internal server error",
      },
    });
  }

  public static updateTemplate(
    id: number,
    body: UpdateMasterTemplatePayload
  ): CancelablePromise<{ message: string; data: MasterTemplateItem }> {
    return __request(OpenAPI, {
      method: "PUT",
      url: `/project/master-template/${id}`,
      body: body,
      errors: {
        400: "Invalid input",
        404: "Template not found",
        500: "Internal server error",
      },
    });
  }

  public static publishTemplate(
    id: number
  ): CancelablePromise<{ message: string; data: MasterTemplateItem }> {
    return __request(OpenAPI, {
      method: "POST",
      url: `/project/master-template/${id}/publish`,
      errors: {
        404: "Template not found",
        500: "Internal server error",
      },
    });
  }

  public static deleteTemplate(id: number): CancelablePromise<{ message: string }> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/project/master-template/${id}`,
      errors: {
        404: "Template not found",
        500: "Internal server error",
      },
    });
  }
}
