import {JobWork} from "../../models/procurement/job_work";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";




export class JobWorkService {
  public static postJobWork(body: {
    id?: number;
    prid: number;
    vendor_code: number;
    skuid: number;
    qty: number;
    cop_in_house?: number;
    cop_in_job?: number;
    Vendor_rate?: number;
    vendor_rate?: number;
    process_type?: string;
    remarks?: string;
    bom_data?: any[];
    bomData?: any[];
  }): CancelablePromise<JobWork> {
    return __request(OpenAPI, {
      method: "POST",
      url: "/procurement/job-work/create",
      body: body,
    });
  }

  public static deleteJobWork(prid: number): CancelablePromise<JobWork[]> {
    return __request(OpenAPI, {
      method: "DELETE",
      url: `/procurement/job-work/delete/${prid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Job Work Found for this PR",
      },
    });
  }

  public static getJobWorkByPrid(prid: number): CancelablePromise<JobWork[]> {
    return __request(OpenAPI, {
      method: "GET",
      url: `/procurement/job-work/prid/${prid}`,
      errors: {
        500: "Internal Server Error",
        204: "No Job Work Found for this PR",
      },
    });
  }

  public static editJobWork(
    body: {
      id?: number;
      skuid: number;
      qty: number;
      cop_in_house?: number;
      cop_in_job?: number;
      vendor_code: number;
      vendor_rate?: number;
      Vendor_rate?: number;
      process_type?: string;
      remarks?: string;
      bom_data?: any[];
      bomData?: any[];
    }[],
    prid: number
  ): CancelablePromise<JobWork[]> {
    return __request(OpenAPI, {
      method: "PATCH",
      url: `/procurement/job-work/edit/${prid}`,
      body: {
        other_job_work: body, // wrap the array here
      },
      mediaType: "application/json",
      errors: {
        500: "Internal Server Error",
        204: "No Job Work Found for this PR",
      },
    });
  }
}








