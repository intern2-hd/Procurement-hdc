export type TicketBifurcation = {
    project_id: number; 
    parent_id:number;
    project_name: string;        // primary key
    sku_id: number;             // SKU/Product ID
    requester_id: number;       // User ID who requested
    owner_id: number;           // User ID assigned
    qty: number;                // quantity
    uom?: string;               // optional, unit of measure
    deadline_date?: string;     // optional, ISO date string
    remarks?: string;           // optional
    ticket_type: string;        // optional
    is_new: boolean;            // defaults to true
    state: "raised" | "approved" | "in_production" | "in_packaging" | "completed" | "cancelled"; 
    status: string;             // user-friendly state description
    approved_date?: string;     // optional, ISO date string
    approved_by?: number;       // User ID
    created_by: number;         // User ID
    created_at: string;         // ISO date string
    updated_by: number;         // User ID
    updated_at: string; 
    skus: string[];  
    start_date: string;
    completion_date?: string; 
    status_remarks?: string;          // ISO date string
    assigned_department?:string;
    sub_ticket_count:number;
};
