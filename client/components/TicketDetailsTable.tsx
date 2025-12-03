// File: components/TicketDetailsTable.tsx

import * as React from "react";
import { SkuTicketDetail } from "@/middleware/services/project-house/pendencyServices"; // Make sure SkuTicketDetail type is in your services.ts
import { format } from "date-fns";
import { cn } from "@/lib/utils"; // Assuming utils path

interface TicketDetailsTableProps {
  data: SkuTicketDetail[];
  isLoading: boolean;
}

export function TicketDetailsTable({ data, isLoading }: TicketDetailsTableProps) {
  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-40">
        <p>Loading ticket details...</p>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex justify-center items-center h-40">
        <p>No active tickets found for this SKU.</p>
      </div>
    );
  }

  // Calculate totals
  const totalRequiredQty = data.reduce(
    (sum, ticket) => sum + (ticket.required_qty || 0),
    0,
  );
  const totalCompletedQty = data.reduce(
    (sum, ticket) => sum + (ticket.completed_qty || 0),
    0,
  );

  return (
    <div className="overflow-y-auto flex-grow" style={{ maxHeight: "70vh" }}>
      <table className="w-full text-sm text-left">
        {/* Table Header (Sticky) */}
        <thead className="text-xs text-muted-foreground uppercase bg-muted sticky top-0">
          <tr>
            <th scope="col" className="px-6 py-3 w-[80px]">
              Ticket ID
            </th>
            <th scope="col" className="px-6 py-3">
              Ticket Type
            </th>
            <th scope="col" className="px-6 py-3">
              Project Name
            </th>
            <th scope="col" className="px-6 py-3 w-[120px]">
              Owner
            </th>
            <th scope="col" className="px-6 py-3 w-[120px]">
              Raised On
            </th>
            <th scope="col" className="px-6 py-3 w-[120px]">
              Start Date
            </th>
            <th scope="col" className="px-6 py-3 w-[120px]">
              Status
            </th>
            <th scope="col" className="px-6 py-3 w-[120px]">
              Deadline
            </th>
            <th scope="col" className="px-6 py-3 text-right w-[150px]">
              Qty (Done / Required)
            </th>
          </tr>
        </thead>
        {/* Table Body */}
        <tbody>
          {data.map((item) => (
            <tr key={item.ticket_id} className="bg-card border-b hover:bg-muted/50">
              <td className="px-6 py-4 font-medium">{item.ticket_id}</td>
              <td className="px-6 py-4">{item.ticket_type}</td>
              <td className="px-6 py-4">{item.project_name}</td>
              <td className="px-6 py-4">{item.owner_name}</td>
              <td className="px-6 py-4">
                {item.created_at
                  ? format(new Date(item.created_at), "MMM d, yyyy")
                  : "N/A"}
              </td>
              <td className="px-6 py-4">
                {item.start_date
                  ? format(new Date(item.start_date), "MMM d, yyyy")
                  : "N/A"}
              </td>
              <td className="px-6 py-4">
                <span
                  className={cn(
                    "font-semibold",
                    item.status === "Completed"
                      ? "text-green-600"
                      : "text-orange-600",
                  )}
                >
                  {item.status}
                </span>
              </td>
              <td className="px-6 py-4">
                {item.deadline_date
                  ? format(new Date(item.deadline_date), "MMM d, yyyy")
                  : "N/A"}
              </td>
              <td className="px-6 py-4 text-right font-medium">
                {item.completed_qty || 0} / {item.required_qty || 0}
              </td>
            </tr>
          ))}
          {/* Total Row */}
          <tr className="bg-muted font-bold sticky bottom-0 border-t-2 border-primary">
            <td colSpan={5} className="px-6 py-3 text-right">
              Total Active Qty for SKU:
            </td>
            <td className="px-6 py-3 text-right text-primary">
              {totalCompletedQty} / {totalRequiredQty}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
