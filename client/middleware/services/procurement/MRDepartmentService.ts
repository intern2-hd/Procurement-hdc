import { MRDepartment } from "../../models/procurement/MRDepartment";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export interface MonthlyTotals {
  jan: number;
  feb: number;
  mar: number;
  apr: number;
  may: number;
  jun: number;
  jul: number;
  aug: number;
  sep: number;
  oct: number;
  nov: number;
  dec: number;
}
export interface DepartmentSpendingReport {
  department: string;
  monthly_totals: MonthlyTotals;
  year_total: number;
}
export interface SpendingDetail {
  mr_id: number;
  po_number: string | null;
  owner_name: string;
  date: string; // "YYYY-MM-DD"
  type_name: string;
  details: string;
  vendor_name: string;
  bifurcation_month: string; // "YYYY-MM-DD"
  bifurcation_amount: number;
}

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

  public static getDepartmentSpendingReport(
    year: number,
  ): CancelablePromise<Array<DepartmentSpendingReport>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr-department/spending_report",
      query: {
        year: year, // This passes ?year=2025 in the URL
      },
      errors: {
        500: "Internal Server Error",
        204: "No spending data found for that year",
      },
    });
  }
  public static getDepartmentSpendingDetails(
    year: number,
    monthNumber: number,
    departmentName: string,
  ): CancelablePromise<Array<SpendingDetail>> {
    return __request(OpenAPI, {
      method: "GET",
      url: "/procurement/mr-department/spending_report/details",
      query: {
        year: year,
        month: monthNumber,
        department_name: departmentName,
      },
      errors: {
        400: "Bad Request - Validation Error",
        500: "Internal Server Error",
        204: "No detailed records found",
      },
    });
  }
}
