export type TicketNotification = {
    id: number;                     // Primary key
    ticket_id: number;              // Associated ticket ID
    receptient_id: number;
    sender_id: number;  
    event_type: string;
    title: string;      
    message: string;
    is_read: boolean;   
    created_at: Date;
    read_at: Date;                  // User ID who created the notification
}
