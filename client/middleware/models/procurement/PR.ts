export type PR = {
  id: number;
  owner: number;
  date: string;
  created_at: string;
  is_new: boolean;
  remarks: string;

  pr_reviewed_date: string;
  pr_reviewed_by: number;
  pr_approved_date: string;
  pr_approved_by: number;

  // Formatted fields from backend
  pr_raised_date_formatted: string;
  pr_reviewed_date_formatted: string;
  pr_approved_date_formatted: string;

  mrid: number;
  is_priority: boolean;
  location: string;
  rfq_raised: boolean;
  rfq_date: string;
  mr_raised: boolean;
  mr_date: string;
  po_released: boolean;
  po_released_date: string;
  has_jobwork_bom_issue: boolean;
};
