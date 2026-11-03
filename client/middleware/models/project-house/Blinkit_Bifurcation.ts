// Assuming you have Product and User interfaces defined elsewhere
// import { ProductExportType, UserExportType } from "./other-models"; 

export interface BlinkitFileItemExportType {
    id: number;
    file_id: number;
    item_code: string;
    sku_id?: number | null;
    sku_name?: string | null;
    product?: any; // Replace 'any' with ProductExportType
    qty?: number | null;
    mrp?: number | null;
    barcode?: number | null;
    product_description?: string | null;
    allocated_courier_charge?: number | null;
}

export interface BlinkitFileExportType {
    id: number;
    ticket_id: number;
    file_path: string;
    original_filename?: string | null;
    uploaded_at: string; // ISO date string
    uploaded_by: number;
    warehouse_name?: string | null;
    
    is_dispatched_approved?: boolean;
    dispatched_approved_at?: string | null;
    approval_remarks?: string | null;
    courier_charges?: number | null;
    courier_charges_added_by?: number | null;
    courier_charges_added_at?: string | null;
    security_otp?: string | null;
    otp_generated_at?: string | null;
    
    total_qty?: number | null;
    charge_per_qty?: number | null;
    skus_added?: number;
    
    // Relationships (if serialized and included)
    // user?: UserExportType;
    items: BlinkitFileItemExportType[];

}