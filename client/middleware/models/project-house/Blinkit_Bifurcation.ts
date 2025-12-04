// Assuming you have Product and User interfaces defined elsewhere
// import { ProductExportType, UserExportType } from "./other-models"; 

export interface BlinkitFileItemExportType {
    id: number;
    file_id: number;
    item_code: string;
    sku_id?: number | null;
    product?: any; // Replace 'any' with ProductExportType
    qty?: number | null;
    mrp?: number | null;
    barcode?: number | null;
    product_description?: string | null;
}

export interface BlinkitFileExportType {
    id: number;
    ticket_id: number;
    file_path: string;
    original_filename?: string | null;
    uploaded_at: string; // ISO date string
    uploaded_by: number;
    
    // Relationships (if serialized and included)
    // user?: UserExportType;
    items: BlinkitFileItemExportType[];
}