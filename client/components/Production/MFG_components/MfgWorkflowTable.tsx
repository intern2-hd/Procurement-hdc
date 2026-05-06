"use client";

import React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { 
  CheckCircle2, 
  Package, 
  Ticket as TicketIcon, 
  Clock,
  ExternalLink
} from "lucide-react";
import Link from "next/link";

import TallyEntryDialog from "./TallyMfgSkuEntryDialog";

interface MfgWorkflowTableProps {
  data: any[];
}

export default function MfgWorkflowTable({ data }: MfgWorkflowTableProps) {
  
  // Helper to render the status cells with higher contrast
  const StatusCell = ({ 
    value, 
    type = "boolean" 
  }: { 
    value: any; 
    type?: "boolean" | "text" 
  }) => {
    if (type === "text") {
      if (value === "NA") return <span className="text-[11px] font-black text-slate-300 dark:text-slate-700 italic">NA</span>;
      if (value === "Completed") return <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 mx-auto" strokeWidth={3} />;
      return <div className="h-5 w-5 rounded-md border-2 border-slate-200 dark:border-slate-800 mx-auto" />; 
    }

    return value ? (
      <div className="flex justify-center">
        <div className="bg-emerald-600 dark:bg-emerald-500 rounded-md p-1 shadow-md">
          <CheckCircle2 className="h-4 w-4 text-white" strokeWidth={3} />
        </div>
      </div>
    ) : (
      <div className="h-6 w-6 rounded-md border-2 border-slate-200 dark:border-slate-800 mx-auto transition-colors group-hover:border-slate-300 dark:group-hover:border-slate-600" />
    );
  };

  const [selectedTallyManifest, setSelectedTallyManifest] = React.useState<number | null>(null);
  const [selectedLedgerId, setSelectedLedgerId] = React.useState<number | null>(null);
  const [isTallyOpen, setIsTallyOpen] = React.useState(false);


const openTally = (manifestId: number | null, ledgerId: number, sku: string) => {
    console.log(`OPENING TALLY: SKU ${sku} | Manifest: ${manifestId} | Ledger: ${ledgerId}`);
    setSelectedTallyManifest(manifestId);
    setSelectedLedgerId(ledgerId); 
    setIsTallyOpen(true);
  };

  return (
    <div className="rounded-[1.6rem] overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-slate-900 dark:bg-black">
            <TableRow className="hover:bg-slate-900 border-none">
              <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16 text-center border-r border-white/5 w-[100px]">
                Ticket ID
              </TableHead>
              <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16 border-r border-white/5 min-w-[140px]">
                Plan Source
              </TableHead>
              <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16 border-r border-white/5 min-w-[160px]">
                Daily Batch
              </TableHead>
              <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16 border-r border-white/5 min-w-[220px]">
                SKU Details
              </TableHead>
              <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16 text-center border-r border-white/5 w-[80px]">
                Qty
              </TableHead>
              <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16 text-center border-r border-white/5 w-[80px]">
                Adjusted Batch Qty
              </TableHead>

              {/* Workflow Columns */}
              {["Material Issued", "Production Complete", "Extra Mat. Submitted", "BOM Procure", "BOM Tally", "Tally Entry", "QC Check", "Vinculum"].map((head, i) => (
                <TableHead key={i} className={cn(
                  "text-white font-black uppercase text-[9px] tracking-tight leading-tight text-center border-r border-white/5 px-2",
                  (head === "BOM Procure" || head === "BOM Tally") && "bg-indigo-500/20"
                )}>
                  {head.split(' ').map((word, idx) => <React.Fragment key={idx}>{word}<br/></React.Fragment>)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={13} className="h-40 text-center bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="flex flex-col items-center gap-3 text-slate-300 dark:text-slate-700">
                    <Package size={40} strokeWidth={1} />
                    <p className="text-xs font-black uppercase tracking-widest italic">No traceable records found</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              data.map((row, index) => (
                <TableRow 
                  key={row.id || index} 
                  className={cn(
                    "group border-b border-slate-100 dark:border-slate-900 transition-all hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20",
                    index % 2 === 0 ? "bg-white dark:bg-slate-950" : "bg-slate-50/30 dark:bg-slate-900/10"
                  )}
                >
                  {/* 🎫 Ticket ID Column */}
                  <TableCell className="border-r border-slate-100 dark:border-slate-900 text-center">
                    <Link href={`/project-house/sub_project/${row.ticket_id}`}>
                      <div className="inline-flex items-center gap-1.5 bg-slate-900 dark:bg-indigo-600 text-white px-3 py-1.5 rounded-lg font-black text-[13px] hover:scale-105 transition-transform cursor-pointer shadow-md">
                        <TicketIcon size={12} className="text-indigo-400 dark:text-white" />
                        #{row.ticket_id}
                      </div>
                    </Link>
                  </TableCell>

                  {/* 🗓️ Monthly Plan Source */}
                  <TableCell className="border-r border-slate-100 dark:border-slate-900 px-4">
                    <Link href={`/worker-task-master/Prodcution_mfg_plan/${row.plan_id}`}>
                      <div className="flex flex-col group/plan cursor-pointer">
                        <span className="text-[13px] font-black text-slate-900 dark:text-slate-100 uppercase leading-none group-hover/plan:text-indigo-600 transition-colors flex items-center gap-1">
                          {row.plan_name} <ExternalLink size={10} className="opacity-0 group-hover/plan:opacity-100" />
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 mt-1 uppercase italic tracking-tighter">Plan Ref: {row.plan_id}</span>
                      </div>
                    </Link>
                  </TableCell>

                  {/* 🚀 Daily Plan Batch */}
                  <TableCell className="border-r border-slate-100 dark:border-slate-900 px-4">
                    {row.daily_plan_name ? (
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-2 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
                          <span className="text-[12px] font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-tight">
                            {row.daily_plan_name}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-600 ml-4 uppercase">Batch #{row.daily_plan_id}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-slate-300 dark:text-slate-800 italic px-2">
                        <Clock size={14} />
                        <span className="text-[11px] font-black uppercase tracking-tighter">Waiting for Batch</span>
                      </div>
                    )}
                  </TableCell>

                  {/* 📦 SKU & Large Image */}
                  <TableCell className="border-r border-slate-100 dark:border-slate-900 py-5">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl overflow-hidden border-2 border-white dark:border-slate-800 shadow-lg bg-white dark:bg-slate-900 flex-shrink-0">
                        {row.product_image ? (
                          <img src={row.product_image} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-slate-200 dark:text-slate-800">
                            <Package size={24} />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[14px] font-black text-slate-900 dark:text-white uppercase tracking-tight leading-none mb-1">
                          {row.sku_code}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                          {row.sku_name}
                        </span>
                      </div>
                    </div>
                  </TableCell>

                  {/* 🔢 Qty */}
                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900 font-black text-indigo-600 dark:text-indigo-400 text-lg">
                    {row.qty}
                  </TableCell>

                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900 font-black text-indigo-600 dark:text-indigo-400 text-lg">
                    {row.adjusted_batch_qty !== null ? row.adjusted_batch_qty : (<span className="text-sm font-bold text-slate-400 italic">NA</span>)}
                  </TableCell>

                  {/* ⚡ Workflow Statuses */}
                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900"><StatusCell value={row.is_material_issued} /></TableCell>
                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900"><StatusCell value={row.is_production_complete} /></TableCell>
                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900"><StatusCell value={row.is_extra_material_submitted} /></TableCell>
                  
                  {/* ⚡ BOM Procure Column */}
<TableCell className="text-center border-r border-slate-100 dark:border-slate-900 bg-indigo-50/20 dark:bg-indigo-900/10 p-0">
  <Link href={`/worker-task-master/BomMaterialPannel/${row.id}`} className="block w-full h-full py-5 hover:bg-indigo-50/50 transition-colors">
    <StatusCell value={row.bom_updated_procure} type="text" />
  </Link>
</TableCell>
                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900 bg-indigo-50/20 dark:bg-indigo-900/10">
                  <Link href={`/worker-task-master/BomMaterialPannel/${row.id}`} className="block w-full h-full py-5 hover:bg-indigo-50/50 transition-colors">
                    <StatusCell value={row.bom_updated_tally} type="text" />
                    </Link>
                  </TableCell>

<TableCell 
                  className="text-center border-r border-slate-100 dark:border-slate-900 cursor-pointer hover:bg-indigo-50/50 transition-all"
                  // PASSING: manifest_id (for query), row.id (as ledger_id), and sku_code (for log)
                  onClick={() => openTally(row.manifest_id, row.id, row.sku_code)} 
                >
                  <div className="flex flex-col items-center gap-1">
                    <StatusCell value={row.tally_production_entry} />
                    <span className="text-[8px] font-black text-indigo-500 uppercase tracking-tighter">
                      {row.tally_production_entry ? "View Audit" : "Enter Tally"}
                    </span>
                  </div>
                </TableCell>
                  <TableCell className="text-center border-r border-slate-100 dark:border-slate-900"><StatusCell value={row.is_qc_complete} /></TableCell>
                  <TableCell className="text-center border-slate-100 dark:border-slate-900">
                    <StatusCell value={row.is_vinculum_updated} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <TallyEntryDialog 
        manifestId={selectedTallyManifest}
        ledgerId={selectedLedgerId}
        
        isOpen={isTallyOpen}
        onClose={() => setIsTallyOpen(false)}
      />
    </div>
    
  );
}