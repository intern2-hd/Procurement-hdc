"use client";

import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { ArrowUpDown, Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { PR } from "@/middleware/models/procurement/PR";
import { PRLifecycleDialog } from "./PRLifecycleDialog";
import { useState, useMemo } from "react";
import { cn, getSLA } from "@/lib/utils";

// Keep helper functions outside
const sortHeader =
  <TData, TValue>(label: string) =>
  (header: HeaderContext<TData, TValue>) => {
    const { column } = header;
    return (
      <div className="flex justify-center w-full">
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          {label}
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      </div>
    );
  };

function StatusCell({
  done,
  date,
  prevDate,
  show,
}: {
  done: boolean;
  date?: string | null;
  prevDate?: string | null;
  show: boolean;
}) {
  if (!show) return <div className="flex items-center justify-center">—</div>;

  const sla = getSLA(prevDate, date);

  return (
    <div className="flex flex-col items-center justify-center gap-0.5">
      <div className="flex items-center gap-1">
        {done ? (
          <span className="text-green-600 text-sm">✅</span>
        ) : (
          <span className="text-red-600 text-sm">❌</span>
        )}
      </div>
      {prevDate && (
        <span
          className={cn(
            "text-[9px] font-medium whitespace-nowrap",
            done ? "text-gray-500" : "text-blue-600 font-bold",
          )}
        >
          {done ? sla : `pending ${sla}`}
        </span>
      )}
    </div>
  );
}

type PRTableProps = {
  data: PR[];
};

export function PRTable({ data }: PRTableProps) {
  const router = useRouter();

  // 1. States are defined here
  const [selectedPrId, setSelectedPrId] = useState<number | null>(null);
  const [isTraceDialogOpen, setIsTraceDialogOpen] = useState(false);

  // 2. Define columns INSIDE the component so they can access the state setters
  const columns = useMemo(
    (): ColumnDef<PR>[] => [
      {
        id: "view",
        header: "View",
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push(`/procurement/prs/${row.original.id}`)}
          >
            <Eye className="w-4 h-4" />
          </Button>
        ),
      },
      {
        accessorKey: "id",
        header: sortHeader("PR ID"),
        cell: ({ row }) => {
          const prId = row.original.id;
          const isPriority = row.original.is_priority;

          return (
            <div
              className="grid grid-cols-[1fr_50px] items-center gap-2 mx-auto w-fit min-w-[100px] cursor-pointer group"
              onClick={() => {
                // Now these are defined and accessible!
                setSelectedPrId(prId);
                setIsTraceDialogOpen(true);
              }}
            >
              <span className="text-right font-bold text-blue-600 group-hover:underline decoration-2 underline-offset-4">
                {prId}
              </span>
              <div className="flex items-center gap-1">
                {isPriority && (
                  <span className="bg-red-100 text-red-700 text-[9px] px-1.5 py-0.5 rounded-full border border-red-200 animate-pulse font-black uppercase">
                    Urgent
                  </span>
                )}

                {row.original.has_jobwork_bom_issue && (
                  <div className="relative group">
                    <span className="text-yellow-600 cursor-help text-lg leading-none">
                      ⚠️
                    </span>

                    <div
                      className="
        absolute bottom-full mb-1 left-1/2 -translate-x-1/2
        hidden group-hover:block
        bg-black text-white text-[10px]
        px-2 py-1 rounded shadow-lg whitespace-nowrap z-50
      "
                    >
                      BOM data not available for job work
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "owner",
        header: sortHeader("PR Owner"),
      },
      {
        accessorKey: "location",
        header: sortHeader("Location"),
        cell: ({ row }) => {
          const location = row.original.location;
          return (
            <div className="flex justify-center">
              <span
                className={cn(
                  "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border",
                  location === "Ahmedabad"
                    ? "bg-purple-50 text-purple-700 border-purple-200"
                    : "bg-blue-50 text-blue-700 border-blue-200",
                )}
              >
                {location || "N/A"}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "date",
        header: sortHeader("Date"),
      },
      {
        accessorKey: "pr_reviewed_date",
        header: "PR Reviewed",
        cell: ({ row }) => {
          const pr = row.original;
          return (
            <StatusCell
              done={!!pr.pr_reviewed_date}
              date={pr.pr_reviewed_date}
              prevDate={pr.created_at}
              show={true}
            />
          );
        },
      },
      {
        accessorKey: "pr_approved_date",
        header: "PR Approved",
        cell: ({ row }) => {
          const pr = row.original;
          return (
            <StatusCell
              done={!!pr.pr_approved_date}
              date={pr.pr_approved_date}
              prevDate={pr.pr_reviewed_date}
              show={!!pr.pr_reviewed_date}
            />
          );
        },
      },
      {
        accessorKey: "rfq_raised",
        header: "RFQ Raised",
        cell: ({ row }) => {
          const pr = row.original;
          return (
            <StatusCell
              done={pr.rfq_raised}
              date={pr.rfq_date}
              prevDate={pr.pr_approved_date}
              show={!!pr.pr_approved_date}
            />
          );
        },
      },
      {
        accessorKey: "mr_raised",
        header: "PO Raised",
        cell: ({ row }) => {
          const pr = row.original;
          return (
            <StatusCell
              done={pr.mr_raised}
              date={pr.mr_date}
              prevDate={pr.rfq_date}
              show={pr.rfq_raised}
            />
          );
        },
      },
      {
        accessorKey: "po_released",
        header: "PO Released",
        cell: ({ row }) => {
          const pr = row.original;
          return (
            <StatusCell
              done={pr.po_released}
              date={pr.po_released_date}
              prevDate={pr.mr_date}
              show={pr.mr_raised}
            />
          );
        },
      },
    ],
    [router],
  ); // Re-run only if router changes

  const initialSorting = [{ id: "id", desc: false }];

  return (
    <div className="w-full pb-6">
      <DataTable
        columns={columns}
        data={data}
        initialState={{ sorting: initialSorting }}
      />

      {/* 3. Dialog handles its own fetching based on selectedPrId */}
      <PRLifecycleDialog
        prId={selectedPrId}
        open={isTraceDialogOpen}
        onOpenChange={setIsTraceDialogOpen}
      />
    </div>
  );
}
