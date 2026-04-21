export type GateEntryBifurcation = {
  gate_entry_no: string;
  vendor_name: string;
  packet_count: number;
  bill_no?: string;
  po_number?: string;
  process_type?: string;
  provisional_vendor_id?: number;
  purchase_list_id?: number;
  identified_items?: any[];
  is_imprest_paid?: boolean;
  imprest_person?: string;
  imprest_amount?: number;
  imprest_remarks?: string;
  imprest_date?: string;
};
