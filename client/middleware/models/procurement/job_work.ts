import { number } from "zod";

export type JobWork = {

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
    
}