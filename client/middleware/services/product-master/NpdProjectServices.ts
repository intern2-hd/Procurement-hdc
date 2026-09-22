import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export type CreateNpdProjectPayload = {
  project_name: string;
  owner_id: number;
  start_date?: string;
  deadline?: string;
  remarks?: string;
};

export type UpdateNpdProjectPayload = {
  project_name?: string;
  owner_id?: number;
  start_date?: string;
  deadline?: string;
  revised_deadline?: string;
  remarks?: string;
  status?: string;
};

export type NpdProjectListItem = {
  id: number;
  project_name: string;
};

export type NpdProject = {
  id: number;
  project_name: string;
  owner_id: number;
  owner_name?: string;
  owner_email?: string;
  start_date?: string;
  deadline?: string;
  revised_deadline?: string;
  remarks?: string;
  status: string;
  sku_count?: number;
  products?: any[];
  created_by: number;
  created_at: string;
  updated_at: string;
};

export class NpdProjectServices {
  public static createNpdProject(
    body: CreateNpdProjectPayload
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/project/npd-project/create",
      body: body,
      errors: {
        400: "Invalid input or missing fields",
        500: "Internal server error",
      },
    });
  }

  public static getAllNpdProjects(): CancelablePromise<NpdProject[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/npd-project/all",
      errors: {
        500: "Internal server error",
      },
    });
  }

  public static getNpdProjectDetails(id: number): CancelablePromise<NpdProject> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/project/npd-project/${id}`,
      errors: {
        404: "NPD Project not found",
        500: "Internal server error",
      },
    });
  }

  public static updateNpdProject(
    id: number,
    body: UpdateNpdProjectPayload
  ): CancelablePromise<any> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/project/npd-project/update/${id}`,
      body: body,
      errors: {
        400: "Invalid input or missing fields",
        404: "NPD Project not found",
        500: "Internal server error",
      },
    });
  }

  public static getNpdProjectList(): CancelablePromise<NpdProjectListItem[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/project/npd-project/list",
      errors: {
        500: "Internal server error",
      },
    });
  }
}
