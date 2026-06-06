"use client";

import React from "react";
import Link from "next/link";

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
  ExternalLink,
  Filter,
  XCircle,
} from "lucide-react";

import TallyEntryDialog from "./TallyMfgSkuEntryDialog";

interface MfgWorkflowTableProps {
  data: any[];
  activeTab: "pending" | "completed";
  setActiveTab: (tab: "pending" | "completed") => void;
}

export default function MfgWorkflowTable({
  data,
  activeTab,
  setActiveTab,
}: MfgWorkflowTableProps) {

  const [selectedTallyManifest, setSelectedTallyManifest] =
    React.useState<number | null>(null);

  const [selectedLedgerId, setSelectedLedgerId] =
    React.useState<number | null>(null);

  const [isTallyOpen, setIsTallyOpen] =
    React.useState(false);

  // =========================================================
  // FILTER STATE
  // =========================================================

  const [stageFilter, setStageFilter] = React.useState("all");
  const [selectedSkuFilter, setSelectedSkuFilter] = React.useState("all");

  // Extract unique SKUs for the Goods filter dropdown
  const uniqueSkus = React.useMemo(() => {
    const skusMap = new Map<string, string>(); // sku_code -> sku_name
    data.forEach((row) => {
      if (row.sku_code) {
        skusMap.set(row.sku_code, row.sku_name || row.sku_code);
      }
    });
    return Array.from(skusMap.entries()).map(([code, name]) => ({ code, name }));
  }, [data]);

  // =========================================================
  // STAGE FILTER LOGIC
  // =========================================================

  const filteredData = React.useMemo(() => {
    let result = data;

    // Filter by Goods (SKU) first
    if (selectedSkuFilter !== "all") {
      result = result.filter((row) => row.sku_code === selectedSkuFilter);
    }

    if (stageFilter === "all") return result;

    if (stageFilter === "closed") {
      return result.filter(
        (row) =>
          row.is_material_issued &&
          row.is_production_complete &&
          row.is_qc_complete &&
          row.is_vinculum_updated
      );
    }

    return result.filter((row) => {
      switch (stageFilter) {
        case "material_issued":
          return row.is_material_issued;

        case "production_complete":
          return row.is_production_complete;

        case "extra_material":
          return row.is_extra_material_submitted;

        case "bom_procure":
          return row.is_Bom_Apporved_Procure;

        case "bom_tally":
          return row.is_Bom_Apporved_tally;

        case "tally_entry":
          return row.tally_production_entry;

        case "qc_complete":
          return row.is_qc_complete;

        case "vinculum":
          return row.is_vinculum_updated;

        case "pending":
          return (
            !row.is_material_issued &&
            !row.is_production_complete
          );

        default:
          return true;
      }
    });
  }, [data, stageFilter, selectedSkuFilter]);

  // =========================================================
  // STATUS CELL
  // =========================================================

  const StatusCell = ({ value }: { value: any }) => {

    return value ? (
      <div className="flex justify-center">
        <div className="bg-emerald-600 rounded-md p-1 shadow-md">
          <CheckCircle2
            className="h-4 w-4 text-white"
            strokeWidth={3}
          />
        </div>
      </div>
    ) : (
      <div className="flex justify-center">
        <div className="h-6 w-6 rounded-md border-2 border-slate-300 dark:border-slate-700" />
      </div>
    );
  };

  // =========================================================
  // OPEN TALLY
  // =========================================================

  const openTally = (
    manifestId: number | null,
    ledgerId: number,
    sku: string
  ) => {

    console.log(
      `OPENING TALLY: SKU ${sku} | Manifest: ${manifestId}`
    );

    setSelectedTallyManifest(manifestId);
    setSelectedLedgerId(ledgerId);
    setIsTallyOpen(true);
  };

  // =========================================================
  // UI
  // =========================================================

  return (
    <div className="space-y-5">

      {/* ================================================= */}
      {/* TABS FOR PENDING / COMPLETED FLOW */}
      {/* ================================================= */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          onClick={() => {
            setActiveTab("pending");
            setSelectedSkuFilter("all");
            setStageFilter("all");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "pending"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          Pending Works
        </button>
        <button
          onClick={() => {
            setActiveTab("completed");
            setSelectedSkuFilter("all");
            setStageFilter("all");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "completed"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          Completed Tasks
        </button>
      </div>

      {/* ================================================= */}
      {/* TOP FILTER BAR */}
      {/* ================================================= */}

      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-[1.6rem] p-5 shadow-xl">

        <div className="flex flex-wrap items-center gap-6">

          {/* STAGE FILTER */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Filter size={18} className="text-indigo-500" />

              <span className="text-[12px] font-black uppercase tracking-widest text-slate-500">
                Stage Filter
              </span>
            </div>

            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="
                h-12
                min-w-[200px]
                rounded-2xl
                border
                border-slate-200
                dark:border-slate-800
                bg-white
                dark:bg-slate-900
                px-5
                text-sm
                font-black
                uppercase
                tracking-wide
                outline-none
              "
            >
              <option value="all">All Records</option>

              <option value="pending">
                Pending Stage
              </option>

              <option value="material_issued">
                Material Issued
              </option>

              <option value="production_complete">
                Production Complete
              </option>

              <option value="extra_material">
                Extra Material Submitted
              </option>

              <option value="bom_procure">
                BOM Procure Approved
              </option>

              <option value="bom_tally">
                BOM Tally Approved
              </option>

              <option value="tally_entry">
                Tally Entry Completed
              </option>

              <option value="qc_complete">
                QC Completed
              </option>

              <option value="vinculum">
                Vinculum Updated
              </option>

              <option value="closed">
                Closed Production
              </option>
            </select>
          </div>

          {/* GOODS FILTER */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Package size={18} className="text-indigo-500" />

              <span className="text-[12px] font-black uppercase tracking-widest text-slate-500">
                Filter Goods
              </span>
            </div>

            <select
              value={selectedSkuFilter}
              onChange={(e) => setSelectedSkuFilter(e.target.value)}
              className="
                h-12
                min-w-[240px]
                max-w-[400px]
                rounded-2xl
                border
                border-slate-200
                dark:border-slate-800
                bg-white
                dark:bg-slate-900
                px-5
                text-sm
                font-black
                uppercase
                tracking-wide
                outline-none
              "
            >
              <option value="all">All Goods</option>
              {uniqueSkus.map((sku) => (
                <option key={sku.code} value={sku.code}>
                  {sku.code} - {sku.name}
                </option>
              ))}
            </select>
          </div>

          <Badge className="h-10 px-4 rounded-xl bg-indigo-600 text-white font-black tracking-wide uppercase">
            {filteredData.length} SKUs
          </Badge>

        </div>
      </div>

      {/* ================================================= */}
      {/* TABLE */}
      {/* ================================================= */}

      <div className="rounded-[1.6rem] overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl">

        <div className="overflow-x-auto">

          <Table>

            {/* ================================================= */}
            {/* HEADER */}
            {/* ================================================= */}

            <TableHeader className="bg-slate-900 dark:bg-black">

              <TableRow className="hover:bg-slate-900 border-none">

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest h-16">
                  Ticket
                </TableHead>

                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest">
                  Plan
                </TableHead>

                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest">
                  Daily Batch
                </TableHead>

                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest min-w-[240px]">
                  SKU
                </TableHead>

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest">
                  Qty
                </TableHead>

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest">
                  Adjusted Qty
                </TableHead>

                {[
                  "Material Issued",
                  "Production Com",
                  "Return Material",
                  "BOM Procure",
                  "BOM Tally",
                  "Tally Entry",
                  "QC",
                  "Vinculum",
                ].map((head, i) => (
                  <TableHead
                    key={i}
                    className="text-white text-center font-black uppercase text-[9px]"
                  >
                    {head}
                  </TableHead>
                ))}

              </TableRow>

            </TableHeader>

            {/* ================================================= */}
            {/* BODY */}
            {/* ================================================= */}

            <TableBody>

              {filteredData.length === 0 ? (

                <TableRow>

                  <TableCell
                    colSpan={14}
                    className="h-52 text-center"
                  >

                    <div className="flex flex-col items-center gap-4">

                      <XCircle
                        size={42}
                        className="text-slate-300"
                      />

                      <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                        No Records Found
                      </p>

                    </div>

                  </TableCell>

                </TableRow>

              ) : (

                filteredData.map((row, index) => (

                  <TableRow
                    key={row.id || index}
                    className={cn(
                      "group border-b border-slate-100 dark:border-slate-900 hover:bg-indigo-50/30 transition-all",
                      index % 2 === 0
                        ? "bg-white dark:bg-slate-950"
                        : "bg-slate-50/30 dark:bg-slate-900/20"
                    )}
                  >

                    {/* ================================================= */}
                    {/* TICKET */}
                    {/* ================================================= */}

                    <TableCell className="text-center">

                      <Link
                        href={`/project-house/sub_project/${row.ticket_id}`}
                      >

                        <div className="inline-flex items-center gap-2 bg-slate-900 text-white px-3 py-2 rounded-xl font-black text-xs hover:scale-105 transition-all">

                          <TicketIcon size={12} />

                          #{row.ticket_id}

                        </div>

                      </Link>

                    </TableCell>

                    {/* ================================================= */}
                    {/* PLAN */}
                    {/* ================================================= */}

                    <TableCell>

                      <Link
                        href={`/worker-task-master/Prodcution_mfg_plan/${row.plan_id}`}
                      >

                        <div className="flex flex-col">

                          <span className="text-[13px] font-black uppercase text-slate-900 dark:text-white flex items-center gap-1">

                            {row.plan_name}

                            <ExternalLink size={10} />

                          </span>

                          <span className="text-[10px] font-bold text-slate-400 uppercase">
                            Plan #{row.plan_id}
                          </span>

                        </div>

                      </Link>

                    </TableCell>

                    {/* ================================================= */}
                    {/* DAILY PLAN */}
                    {/* ================================================= */}

                    <TableCell>

                      {row.daily_plan_name ? (

                        <div className="flex flex-col">

                          <span className="text-[12px] font-black uppercase text-indigo-600">
                            {row.daily_plan_name}
                          </span>

                          <span className="text-[10px] text-slate-400 font-bold uppercase">
                            Batch #{row.daily_plan_id}
                          </span>

                        </div>

                      ) : (

                        <div className="flex items-center gap-2 text-slate-400">

                          <Clock size={14} />

                          <span className="text-[11px] font-black uppercase">
                            Waiting
                          </span>

                        </div>

                      )}

                    </TableCell>

                    {/* ================================================= */}
                    {/* SKU */}
                    {/* ================================================= */}

                    <TableCell>

                      <div className="flex items-center gap-4">

                        <div className="h-14 w-14 rounded-2xl overflow-hidden border bg-white shadow-md">

                          {row.product_image ? (

                            <img
                              src={row.product_image}
                              alt=""
                              className="h-full w-full object-cover"
                            />

                          ) : (

                            <div className="h-full w-full flex items-center justify-center">
                              <Package size={20} />
                            </div>

                          )}

                        </div>

                        <div className="flex flex-col">

                          <span className="text-[14px] font-black uppercase text-slate-900 dark:text-white">
                            {row.sku_code}
                          </span>

                          <span className="text-[11px] font-bold text-slate-500">
                            {row.sku_name}
                          </span>

                        </div>

                      </div>

                    </TableCell>

                    {/* ================================================= */}
                    {/* QTY */}
                    {/* ================================================= */}

                    <TableCell className="text-center font-black text-indigo-600 text-lg">
                      {row.qty}
                    </TableCell>

                    <TableCell className="text-center font-black text-indigo-600 text-lg">
                      {row.adjusted_batch_qty ?? "NA"}
                    </TableCell>

                    {/* ================================================= */}
                    {/* STATUS CELLS */}
                    {/* ================================================= */}

                    <TableCell>
                      <StatusCell value={row.is_material_issued} />
                    </TableCell>

                    <TableCell>
                      <StatusCell value={row.is_production_complete} />
                    </TableCell>

                    <TableCell>
                      <StatusCell value={row.is_extra_material_submitted} />
                    </TableCell>

                    {/* BOM PROCURE */}

                    <TableCell className="bg-indigo-50/30 dark:bg-indigo-900/10">

                      <Link
                        href={`/worker-task-master/BomMaterialPannel/${row.id}`}
                      >
                        <StatusCell
                          value={row.is_Bom_Apporved_Procure}
                        />
                      </Link>

                    </TableCell>

                    {/* BOM TALLY */}

                    <TableCell className="bg-indigo-50/30 dark:bg-indigo-900/10">

                      <Link
                        href={`/worker-task-master/BomMaterialPannel/${row.id}`}
                      >
                        <StatusCell
                          value={row.is_Bom_Apporved_tally}
                        />
                      </Link>

                    </TableCell>

                    {/* TALLY */}

                    <TableCell
                      className="cursor-pointer hover:bg-indigo-50/50"
                      onClick={() =>
                        openTally(
                          row.manifest_id,
                          row.id,
                          row.sku_code
                        )
                      }
                    >

                      <div className="flex flex-col items-center gap-1">

                        <StatusCell
                          value={row.tally_production_entry}
                        />

                        <span className="text-[8px] font-black uppercase text-indigo-500">
                          {row.tally_production_entry
                            ? "View"
                            : "Entry"}
                        </span>

                      </div>

                    </TableCell>

                    {/* QC */}

                    <TableCell>
                      <StatusCell value={row.is_qc_complete} />
                    </TableCell>

                    {/* VINCULUM */}

                    <TableCell>
                      <StatusCell value={row.is_vinculum_updated} />
                    </TableCell>

                  </TableRow>

                ))

              )}

            </TableBody>

          </Table>

        </div>

      </div>

      {/* ================================================= */}
      {/* TALLY DIALOG */}
      {/* ================================================= */}

      <TallyEntryDialog
        manifestId={selectedTallyManifest}
        ledgerId={selectedLedgerId}
        isOpen={isTallyOpen}
        onClose={() => setIsTallyOpen(false)}
      />

    </div>
  );
}