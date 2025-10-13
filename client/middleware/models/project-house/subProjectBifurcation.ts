// Payload type for creating sub-projects
export interface CreateSubProjectPayload {
  project_id: number;
  id: number;
  ticket_sku_id: number;
  sub_projects: {
    assigned_to: number;
    assigned_qty: number;
    created_by: number;
    remarks?: string;
    sub_task_type?: string;
  }[];
}

// Response type from backend after creating sub-projects
export interface SubProjectResponse {
  id: number;
  sub_project_code: string;
  project_id: number;
  ticket_sku_id: number;
  assigned_to: number;
  assigned_qty: number;
  remarks?: string;
  sub_task_type?: string;
  status: string;
  created_by: number;
  created_at: string;
  updated_by?: number;
  updated_at: string;
}
