"use client";

import { useState } from "react";
import { useRouter } from "next/navigation"; // For navigation
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshCw, Download, Eye, Loader2, CalendarDays } from "lucide-react";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { toast } from "sonner";

// --- Date Formatter Utility ---
export function formatDateGlobal(date: string | Date | null | undefined) {
  if (!date) return "N/A";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "N/A";

  const day = d.getDate().toString().padStart(2, "0");
  const monthShort = d.toLocaleString("en-US", { month: "short" });
  const year = d.getFullYear();

  return `${day} ${monthShort}, ${year}`; 
}

export default function ManufacturingPlanList({ plans, onRefresh }) {
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const router = useRouter();

  const handleDownload = async (plan: any) => {
    try {
      setDownloadingId(plan.id);
      await ManufacturingPlanService.downloadPlanExcel(plan.id);
      toast.success("Excel generated successfully!");
    } catch (error) {
      toast.error("Failed to download Excel");
    } finally {
      setDownloadingId(null);
    }
  };

  const getStatusColor = (status: string) => {
    const s = status?.toLowerCase() || "";
    if (s.includes("Open")) return "bg-amber-200 text-amber-700 border-amber-200";
    if (s.includes("export")) return "bg-blue-100 text-blue-700 border-blue-200";
    if (s.includes("Closed") || s.includes("closed")) return "bg-red-300 text-red-700 border-black-200";
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  return (
    <div className="border rounded-xl bg-white shadow-sm overflow-hidden">
      <div className="flex justify-between items-center p-4 border-b bg-slate-50/50">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-50 rounded-lg">
            <CalendarDays className="h-5 w-5 text-indigo-600" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-800">Manufacturing Plan Log</h2>
            <p className="text-xs text-slate-500">View and manage manufacturing history</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={onRefresh} className="h-9">
          <RefreshCw className="mr-2 h-3.5 w-3.5" /> Sync Plans
        </Button>
      </div>

      <Table>
        <TableHeader className="bg-slate-50/80">
          <TableRow>
            <TableHead className="w-[60px] text-center">View</TableHead>
            <TableHead className="w-[100px]">ID</TableHead>
            <TableHead className="min-w-[200px]">Plan Name</TableHead>
            <TableHead>Created Date</TableHead>
           
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Export</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {plans.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-center py-20 text-slate-400">
                No manufacturing plans found.
              </TableCell>
            </TableRow>
          ) : (
            plans.map((plan) => (
              <TableRow key={plan.id} className="hover:bg-slate-50/30 transition-colors">
                {/* 1. VIEW BUTTON FIRST */}
                <TableCell className="text-center">
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-8 w-8 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                    onClick={() => router.push(`/worker-task-master/Prodcution_mfg_plan/${plan.id}`)}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                </TableCell>

                {/* 2. ID */}
                <TableCell className="font-mono text-xs text-slate-500">
                  #{plan.id}
                </TableCell>

                {/* 3. PLAN NAME */}
                <TableCell className="font-semibold text-slate-800">
                  {plan.name}
                </TableCell>

                {/* 4. CREATED AT (using your global formatter) */}
                <TableCell className="text-slate-600 text-sm">
                  {formatDateGlobal(plan.created_at)}
                </TableCell>

              

                {/* 6. STATUS */}
                <TableCell>
                  <Badge variant="outline" className={`${getStatusColor(plan.status)} capitalize border shadow-sm`}>
                    {plan.status.replace("_", " ")}
                  </Badge>
                </TableCell>

                {/* 7. DOWNLOAD ACTION */}
                <TableCell className="text-right">
                  <Button 
                    variant="ghost" 
                    size="sm"
                    className="text-blue-600 hover:bg-blue-50 font-medium h-8"
                    disabled={downloadingId === plan.id}
                    onClick={() => handleDownload(plan)}
                  >
                    {downloadingId === plan.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                    ) : (
                      <Download className="h-3.5 w-3.5 mr-2" />
                    )}
                    Excel
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}