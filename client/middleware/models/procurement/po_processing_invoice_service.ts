export type ProcurementPoProcessingInvoice = {

    id:number,
    order_number:string,

    file_name:string,
    file_url:string,
    dowload_url:string,
    grn_number:string,
    grn_date:Date,
    purchase_booking_number:string,
    purchase_booking_date:Date,
    remarks:string,
    created_at:Date,
    updated_at:Date,
    extra_charges?: number | null,
    extra_charges_remarks?: string | null,
}