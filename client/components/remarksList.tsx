"use client";

import { PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";

type RemarksListProps = {
  remarks: PurchaseOrderRemark[];
};

export function RemarksList({ remarks }: RemarksListProps) {
  if (!remarks?.length) {
    return <p className="text-sm text-gray-500">No remarks yet.</p>;
  }

  return (
    <div className="space-y-3">
      <h3 className="text-lg font-medium">Remarks History</h3>
      <ul className="space-y-2">
        {remarks.map((r) => (
          <li key={r.id} className="border p-2 rounded-md">
            <p className="text-sm">{r.remark}</p>
            <p className="text-xs text-gray-500">
              {new Date(r.created_at || "").toLocaleString()}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
