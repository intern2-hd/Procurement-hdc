import { MRDepartment } from "../../models/procurement/MRDepartment";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class MRDepartmentService {
  // List all MR Departments
  public static getAllMRDepartments(): CancelablePromise<Array<MRDepartment>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr-department/list",
      errors: {
        500: "Internal Server Error",
        204: "No MR Department Found",
      },
    });
  }
}
