export type PR = {
  id: number;
  owner: number;
  date: string;
  is_new: boolean;
  remarks: string;

  pr_approved_date: string;
  pr_approved_by: number;

  mrid: number;
};
