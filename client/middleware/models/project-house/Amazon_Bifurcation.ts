

export interface AmazonFbaItemExportType {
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

export interface AmazonFbaFileExportType {
    id: number;
    ticket_id: number;
    file_path: string;
    original_filename?: string | null;
    uploaded_at: string; // ISO date string
    uploaded_by: number;
    
    // Relationships (if serialized and included)
    // user?: UserExportType;
    items: AmazonFbaItemExportType[];
}