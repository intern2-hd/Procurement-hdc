import {JobWork} from "../../models/procurement/job_work";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";




export class JobWorkService{

    public static postJobWork(body:{
    id: number;
    prid:number;
    vendor_code: number;
    skuid: number;
    qty: number;
    cop_in_house: number;
    cop_in_job : number;
    Vendor_rate: number;
    remarks: string;
    bom_data: {
        SelectedSkus: string[],
        unit_of_measure: string,
        quantity: number,


        image_url: string
    }[];

    }): CancelablePromise<JobWork>{
        return __request(OpenAPI,{
            method:"POST",
            url:"/procurement/job-work/create",
            body: body,
        })
    }
}







