"use client";

import { useEffect, useState, useMemo } from "react";
import { PurchaseListService } from "@/middleware/services/procurement/PurchaseListService";
import { MRService } from "@/middleware/services/procurement/MRService";
import useSearchStore from "@/stores/searchStore";
import {
  CheckCircle2,
  Circle,
  Loader2,
  GitBranch,
  AlertCircle,
  Download,
  Search,
  X,
  ChevronUp,
  ChevronDown,
  FlaskConical,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CachedImage } from "@/components/ui/cached-image";

// ── Node (identical to PRLifecycleDialog) ─────────────────────────────────────
const Node = ({
  done,
  warning,
  error,
  label,
  subtext,
  date,
  alwaysShowDate,
  path,
  isBranch = false,
  onDownload,
  mrId,
}: any) => (
  <div
    className={cn(
      "flex flex-col items-center flex-1 relative z-10",
      isBranch ? "min-w-[120px]" : "min-w-[90px]",
    )}
  >
    <div className="group relative">
      <div
        onClick={() => path && window.open(path, "_blank")}
        className={cn(
          "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all bg-background",
          done
            ? warning
              ? "border-orange-500 bg-orange-500 text-white cursor-pointer"
              : "border-green-500 bg-green-500 text-primary-foreground cursor-pointer hover:ring-2 hover:ring-green-500/40 hover:ring-offset-1"
            : error
              ? "border-red-500 bg-red-500 text-white"
              : "border-muted text-muted-foreground",
        )}
      >
        {done ? (
          <CheckCircle2 className="w-4 h-4" />
        ) : error ? (
          <AlertCircle className="w-4 h-4" />
        ) : (
          <Circle className="w-4 h-4" />
        )}
      </div>

      {label === "PO Released" && done && mrId && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDownload?.(mrId);
          }}
          className="absolute -right-6 top-0 p-1 bg-primary/10 text-primary rounded-md hover:bg-primary hover:text-primary-foreground transition-colors border border-primary/20"
          title="Download PO"
        >
          <Download className="w-3 h-3" />
        </button>
      )}
    </div>

    <div className="mt-2 text-center max-w-[110px]">
      <p
        className={cn(
          "text-[9px] font-black uppercase tracking-tight",
          done
            ? warning
              ? "text-orange-600 dark:text-orange-400"
              : "text-green-600 dark:text-green-400"
            : error
              ? "text-red-600 dark:text-red-400"
              : "text-muted-foreground",
        )}
      >
        {label}
      </p>
      <p className="text-[10px] font-bold text-foreground whitespace-normal break-words leading-tight px-1">
        {subtext}
      </p>
      {(done || alwaysShowDate) && date ? (
        <p className="text-[8px] font-medium text-muted-foreground italic">
          {date}
        </p>
      ) : alwaysShowDate ? (
        <p className="text-[8px] font-medium text-muted-foreground italic">
          No delivery date
        </p>
      ) : null}
    </div>
  </div>
);

// ── QC Expandable Node ────────────────────────────────────────────────────────
function QCNode({
  branch,
  warning,
  error,
  expanded,
  onToggle,
}: {
  branch: any;
  warning?: boolean;
  error?: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const hasBatches = branch?.qc_batches?.length > 0;
  return (
    <div className="flex flex-col items-center flex-1 relative z-10 min-w-[120px]">
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (hasBatches) onToggle();
          else
            branch.ge_id &&
              window.open(`/procurement/process/${branch.ge_id}`, "_blank");
        }}
        className={cn(
          "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all bg-background",
          branch.qc_completed
            ? warning
              ? "border-orange-500 bg-orange-500 text-white"
              : "border-green-500 bg-green-500 text-primary-foreground hover:ring-2 hover:ring-green-500/40"
            : error
              ? "border-red-500 bg-red-500 text-white animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.3)]"
              : branch.qc_required
                ? "border-amber-400 text-amber-500"
                : "border-muted text-muted-foreground",
          hasBatches && "cursor-pointer",
        )}
      >
        {branch.qc_completed ? (
          <CheckCircle2 className="w-4 h-4" />
        ) : (
          <Circle className="w-4 h-4" />
        )}
      </button>
      <div className="mt-2 text-center">
        <p
          className={cn(
            "text-[9px] font-black uppercase tracking-tight",
            branch.qc_completed
              ? warning
                ? "text-orange-600 dark:text-orange-400"
                : "text-green-600 dark:text-green-400"
              : error
                ? "text-red-600 dark:text-red-400"
                : "text-muted-foreground",
          )}
        >
          QC{" "}
          {!branch.qc_required && (
            <span className="normal-case font-normal">(Skipped)</span>
          )}
        </p>
        {hasBatches && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            className="inline-flex items-center gap-0.5 mt-1 text-[8px] font-bold text-primary hover:underline"
          >
            <FlaskConical className="w-2.5 h-2.5" />
            {branch.qc_batches.length} batch
            {branch.qc_batches.length > 1 ? "es" : ""}
            {expanded ? (
              <ChevronUp className="w-2.5 h-2.5" />
            ) : (
              <ChevronDown className="w-2.5 h-2.5" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

// ── QC Batch Detail Panel (drops below the branch row) ────────────────────────
function QCBatchPanel({ batches }: { batches: any[] }) {
  return (
    <div className="mt-3 ml-16 animate-in slide-in-from-top-1 duration-150">
      <div className="bg-muted/50 border border-border rounded-xl p-3 space-y-2">
        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground mb-2">
          QC Batch Details
        </p>
        {batches.map((b: any, i: number) => (
          <div
            key={i}
            className="flex items-center gap-3 bg-background border border-border rounded-lg px-3 py-2"
          >
            <span className="text-[10px] font-black text-foreground min-w-[54px]">
              {b.batch_no}
            </span>
            <span
              className={cn(
                "text-[9px] font-bold px-2 py-0.5 rounded-full border",
                b.status === "completed"
                  ? "bg-green-500/10 text-green-600 border-green-500/20"
                  : b.status === "in_progress"
                    ? "bg-blue-500/10 text-blue-600 border-blue-500/20"
                    : b.status === "failed"
                      ? "bg-red-500/10 text-red-500 border-red-500/20"
                      : "bg-muted text-muted-foreground border-border",
              )}
            >
              {b.status}
            </span>
            <div className="flex gap-3 ml-auto">
              <div className="flex flex-col items-center">
                <span className="text-[8px] text-muted-foreground font-bold uppercase">
                  Received
                </span>
                <span className="text-[11px] font-black text-blue-600">
                  {b.received_qty}
                </span>
              </div>
              <div className="w-[1px] bg-border" />
              <div className="flex flex-col items-center">
                <span className="text-[8px] text-muted-foreground font-bold uppercase">
                  Passed
                </span>
                <span className="text-[11px] font-black text-green-600">
                  {b.passed_qty}
                </span>
              </div>
              <div className="w-[1px] bg-border" />
              <div className="flex flex-col items-center">
                <span className="text-[8px] text-muted-foreground font-bold uppercase">
                  Failed
                </span>
                <span className="text-[11px] font-black text-red-500">
                  {b.failed_qty}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Vendor Track (horizontal, scrollable, same as PR dialog) ─────────────────
function VendorTrack({
  track,
  onPODownload,
}: {
  track: any;
  onPODownload: (id: number) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [expandedQC, setExpandedQC] = useState<Record<number, boolean>>({});
  const toggleQC = (idx: number) =>
    setExpandedQC((p) => ({ ...p, [idx]: !p[idx] }));
  const isProvisional = track.is_provisional;

  const statusColors: Record<string, string> = {
    PENDING_REVIEW: "bg-amber-500/10 text-amber-600 border-amber-500/20",
    REVIEWED: "bg-blue-500/10 text-blue-600 border-blue-500/20",
    PR_RAISED: "bg-violet-500/10 text-violet-600 border-violet-500/20",
    INWARDED: "bg-green-500/10 text-green-600 border-green-500/20",
  };

  return (
    <div className="rounded-xl border border-border bg-card/60 overflow-hidden">
      {/* Track header */}
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/40 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "w-2 h-2 rounded-full flex-shrink-0",
              isProvisional ? "bg-orange-400" : "bg-indigo-500",
            )}
          />
          <p className="text-sm font-black">{track.vendor_name}</p>
          <span className="text-[9px] text-muted-foreground uppercase font-bold hidden sm:inline">
            {isProvisional ? "· Provisional" : "· Registered"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {track.sla_status && (
            <Badge className="text-[9px] border bg-red-500/10 text-red-600 border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.2)] animate-pulse">
              {track.sla_status}
            </Badge>
          )}
          <span className="text-[10px] font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded">
            {track.quoted_qty} {track.vendor_uom || ""}
          </span>
          {track.rate != null && (
            <span className="text-[10px] font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded">
              ₹{Number(track.rate).toLocaleString()}
            </span>
          )}
          {collapsed ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground ml-1 flex-shrink-0" />
          ) : (
            <ChevronUp className="w-4 h-4 text-muted-foreground ml-1 flex-shrink-0" />
          )}
        </div>
      </button>

      {/* Timeline (horizontally scrollable) */}
      {!collapsed && (
        <div className="border-t border-border overflow-x-auto">
          <div className="p-6 min-w-max">
            {/* ── REGISTERED path ─────────────────────────────────── */}
            {!isProvisional && (
              <div className="relative flex items-start">
                {/* Main connector line — same as PRLifecycleDialog */}
                <div className="absolute top-[12px] left-0 w-[80%] h-[1.5px] bg-border -z-0" />

                {/* Shopping */}
                <Node
                  label="Shopping"
                  done={true}
                  subtext={`Txn #${track.transaction_id}`}
                  date={track.transaction_date}
                />

                {/* Reviewed */}
                <Node
                  label="Reviewed"
                  done={["REVIEWED", "PR_RAISED", "INWARDED"].includes(
                    track.transaction_status,
                  )}
                />

                {/* PR */}
                <Node
                  label="PR Raised"
                  done={!!track.pr?.id}
                  subtext={track.pr?.id ? `#${track.pr.id}` : null}
                  date={track.pr?.created_at}
                  path={track.pr?.id ? `/procurement/prs` : undefined}
                />

                {/* RFQ */}
                <Node
                  label="RFQ"
                  done={!!track.rfq?.id}
                  subtext={track.rfq?.id ? `#${track.rfq.id}` : null}
                  date={track.rfq?.date}
                  path={
                    track.rfq?.id ? `/procurement/rfqs/${track.rfq.id}` : undefined
                  }
                />

                {/* PO Raised */}
                <Node
                  label="PO Raised"
                  done={!!track.mr?.id}
                  error={!!track.sla_status && track.sla_status.includes("PR")}
                  subtext={track.mr?.id ? `MR #${track.mr.id}` : null}
                  date={track.mr?.date}
                  path={
                    track.mr?.id ? `/procurement/mrs/${track.mr.id}` : undefined
                  }
                />

                {/* Advance (conditional) */}
                {track.advance && (
                  <Node
                    label="Advance"
                    done={["Closed", "Tally Updated"].includes(
                      track.advance.status,
                    )}
                    subtext={
                      track.advance.status +
                      (track.advance.amount
                        ? ` · ₹${Number(track.advance.amount).toLocaleString()}`
                        : "")
                    }
                    date={track.advance.date}
                  />
                )}

                {/* PO Released (with download) */}
                <Node
                  label="PO Released"
                  done={!!track.mr?.po_released}
                  error={
                    !!track.sla_status &&
                    track.sla_status.includes("PO Not Released")
                  }
                  subtext={track.mr?.po_number}
                  date={track.mr?.po_date}
                  path={
                    track.mr?.po_number
                      ? `/procurement/po-processing/${track.mr.po_number}`
                      : undefined
                  }
                  onDownload={onPODownload}
                  mrId={track.mr?.id}
                />

                {/* Expected Delivery (NEW) */}
                {track.mr?.expected_delivery && (
                  <Node
                    label="Expected Delivery"
                    done={track.mr?.fulfillment?.is_fully_received}
                    error={track.mr?.expected_delivery?.is_overdue}
                    subtext={`Order: ${track.mr.expected_delivery.ordered_qty}`}
                    date={track.mr.expected_delivery.date}
                    alwaysShowDate={true}
                  />
                )}

                {/* L-shape branching (Gate entries) — same as PR dialog */}
                <div className="flex-1 flex flex-col gap-12 relative">
                  {(track.gate_entries?.length > 0
                    ? track.gate_entries
                    : [null]
                  ).map((branch: any, bIdx: number) => (
                    <div key={bIdx} className="relative pl-16 flex flex-col">
                      {bIdx > 0 && (
                        <div className="absolute -top-12 left-0 w-[1.5px] h-[calc(100%+3rem)] bg-border" />
                      )}
                      <div className="absolute top-[12px] left-0 w-16 h-[1.5px] bg-border" />
                      <div className="absolute top-[12px] left-16 w-full h-[1.5px] bg-border" />

                      {/* Nodes row */}
                      <div className="flex items-start">
                        {branch ? (
                          <>
                            {/* Gate Entry */}
                            <div className="flex flex-col items-center flex-1 relative z-10 min-w-[120px]">
                              <div
                                onClick={() =>
                                  branch.ge_id &&
                                  window.open(
                                    `/procurement/process/${branch.ge_id}`,
                                    "_blank",
                                  )
                                }
                                className={cn(
                                  "w-6 h-6 rounded-full border-2 flex items-center justify-center cursor-pointer transition-all bg-background",
                                  track.mr?.fulfillment?.is_fully_received
                                    ? "bg-green-500 border-green-500 text-primary-foreground hover:ring-2 hover:ring-green-500/40"
                                    : "bg-orange-500 border-orange-500 text-white hover:ring-2 hover:ring-orange-500/40",
                                )}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </div>
                              <div className="mt-2 text-center">
                                <p
                                  className={cn(
                                    "text-[9px] font-black uppercase tracking-tight",
                                    track.mr?.fulfillment?.is_fully_received
                                      ? "text-green-600 dark:text-green-400"
                                      : "text-orange-600 dark:text-orange-400",
                                  )}
                                >
                                  Gate Entry
                                </p>
                                <p className="text-[10px] font-bold text-foreground">
                                  {branch.ge_no}
                                  {branch.received_qty != null && (
                                    <span className="text-primary ml-1 font-black">
                                      ({branch.received_qty})
                                    </span>
                                  )}
                                </p>
                                {branch.ge_date && (
                                  <p className="text-[8px] italic text-muted-foreground">
                                    {branch.ge_date}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* GRN — before QC */}
                            <Node
                              label="GRN"
                              done={!!branch.grn}
                              error={!!branch.sla_status}
                              warning={!track.mr?.fulfillment?.is_fully_received}
                              subtext={branch.grn}
                              date={branch.grn_date}
                              path={`/procurement/process/${branch.ge_id}`}
                              isBranch
                            />

                            {/* QC — after GRN, expandable */}
                            <QCNode
                              branch={branch}
                              warning={!track.mr?.fulfillment?.is_fully_received}
                              error={
                                !!branch.sla_status &&
                                branch.sla_status.includes("QC")
                              }
                              expanded={!!expandedQC[bIdx]}
                              onToggle={() => toggleQC(bIdx)}
                            />

                            <Node
                              label="Booked"
                              done={!!branch.pb}
                              error={
                                !!branch.sla_status &&
                                branch.sla_status.includes("Booking")
                              }
                              warning={!track.mr?.fulfillment?.is_fully_received}
                              subtext={branch.pb}
                              date={branch.pb_date}
                              path={`/procurement/process/${branch.ge_id}`}
                              isBranch
                            />
                          </>
                        ) : (
                          <>
                            <Node label="Gate Entry" done={false} isBranch />
                            <Node label="GRN" done={false} isBranch />
                            <Node label="QC" done={false} isBranch />
                            <Node label="Booked" done={false} isBranch />
                          </>
                        )}
                      </div>

                      {/* QC batch panel drops below the nodes row */}
                      {branch &&
                        expandedQC[bIdx] &&
                        branch.qc_batches?.length > 0 && (
                          <QCBatchPanel batches={branch.qc_batches} />
                        )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── PROVISIONAL path ─────────────────────────────────── */}
            {isProvisional && (
              <div className="relative flex items-start">
                <div className="absolute top-[12px] left-0 w-[80%] h-[1.5px] bg-border -z-0" />

                <Node
                  label="Shopping"
                  done
                  subtext={`Txn #${track.transaction_id}`}
                  date={track.transaction_date}
                />
                <Node
                  label="Reviewed"
                  done={["REVIEWED", "INWARDED"].includes(track.transaction_status)}
                />

                {/* L-shape into gate entries */}
                <div className="flex-1 flex flex-col gap-12 relative">
                  {(track.gate_entries?.length > 0
                    ? track.gate_entries
                    : [null]
                  ).map((branch: any, bIdx: number) => (
                    <div key={bIdx} className="relative pl-16 flex flex-col">
                      {bIdx > 0 && (
                        <div className="absolute -top-12 left-0 w-[1.5px] h-[calc(100%+3rem)] bg-border" />
                      )}
                      <div className="absolute top-[12px] left-0 w-16 h-[1.5px] bg-border" />
                      <div className="absolute top-[12px] left-16 w-full h-[1.5px] bg-border" />

                      {/* Nodes row */}
                      <div className="flex items-start">
                        {branch ? (
                          <>
                            <div className="flex flex-col items-center flex-1 relative z-10 min-w-[120px]">
                              <div
                                onClick={() =>
                                  branch.ge_id &&
                                  window.open(
                                    `/procurement/process/${branch.ge_id}`,
                                    "_blank",
                                  )
                                }
                                className={cn(
                                  "w-6 h-6 rounded-full border-2 flex items-center justify-center cursor-pointer transition-all bg-background",
                                  track.mr?.fulfillment?.is_fully_received ?? true
                                    ? "bg-green-500 border-green-500 text-primary-foreground hover:ring-2 hover:ring-green-500/40"
                                    : "bg-orange-500 border-orange-500 text-white hover:ring-2 hover:ring-orange-500/40",
                                )}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </div>
                              <div className="mt-2 text-center">
                                <p
                                  className={cn(
                                    "text-[9px] font-black uppercase tracking-tight",
                                    track.mr?.fulfillment?.is_fully_received ?? true
                                      ? "text-green-600 dark:text-green-400"
                                      : "text-orange-600 dark:text-orange-400",
                                  )}
                                >
                                  Direct Inward
                                </p>
                                <p className="text-[10px] font-bold text-foreground">
                                  {branch.ge_no}
                                  {branch.received_qty != null && (
                                    <span className="text-primary ml-1 font-black">
                                      ({branch.received_qty})
                                    </span>
                                  )}
                                </p>
                                {branch.ge_date && (
                                  <p className="text-[8px] italic text-muted-foreground">
                                    {branch.ge_date}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* GRN — before QC */}
                            <Node
                              label="GRN"
                              done={!!branch.grn}
                              warning={
                                !(track.mr?.fulfillment?.is_fully_received ?? true)
                              }
                              subtext={branch.grn}
                              date={branch.grn_date}
                              path={`/procurement/process/${branch.ge_id}`}
                              isBranch
                            />

                            {/* QC — after GRN, expandable */}
                            <QCNode
                              branch={branch}
                              warning={
                                !(track.mr?.fulfillment?.is_fully_received ?? true)
                              }
                              expanded={!!expandedQC[bIdx]}
                              onToggle={() => toggleQC(bIdx)}
                            />

                            <Node
                              label="Booked"
                              done={!!branch.pb}
                              warning={
                                !(track.mr?.fulfillment?.is_fully_received ?? true)
                              }
                              subtext={branch.pb}
                              date={branch.pb_date}
                              path={`/procurement/process/${branch.ge_id}`}
                              isBranch
                            />
                          </>
                        ) : (
                          <>
                            <Node label="Direct Inward" done={false} isBranch />
                            <Node label="GRN" done={false} isBranch />
                            <Node label="QC" done={false} isBranch />
                            <Node label="Booked" done={false} isBranch />
                          </>
                        )}
                      </div>

                      {/* QC batch panel drops below the nodes row */}
                      {branch &&
                        expandedQC[bIdx] &&
                        branch.qc_batches?.length > 0 && (
                          <QCBatchPanel batches={branch.qc_batches} />
                        )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── SKU Item Card (same as PRLifecycleDialog card) ────────────────────────────
function SkuCard({
  item,
  onPODownload,
}: {
  item: any;
  onPODownload: (id: number) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const pct =
    item.requested_qty > 0
      ? Math.min(100, Math.round((item.purchased_qty / item.requested_qty) * 100))
      : 0;

  return (
    <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
      {/* Entire header row is clickable */}
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="w-full p-6 border-b border-border hover:bg-muted/30 transition-colors text-left cursor-pointer"
      >
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-3">
            {/* Image thumbnail — same Popover zoom as other tabs */}
            {item.image_url ? (
              <Popover>
                <PopoverTrigger asChild>
                  <div
                    className="relative w-10 h-10 border rounded-lg overflow-hidden cursor-zoom-in hover:border-indigo-500 transition-all bg-slate-50 dark:bg-slate-900 group flex-shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <CachedImage
                      src={item.image_url}
                      alt={item.product_name}
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                      skeletonClassName="w-full h-full"
                    />
                  </div>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0 border-none bg-transparent shadow-none">
                  <div className="bg-white dark:bg-slate-900 p-1 rounded-xl border-4 border-indigo-500/20 shadow-2xl flex flex-col items-center">
                    <div className="w-full aspect-square bg-slate-50 dark:bg-slate-950 rounded-lg flex items-center justify-center overflow-hidden border border-slate-100 dark:border-slate-800">
                      <CachedImage
                        src={item.image_url}
                        alt={item.product_name}
                        className="max-w-full max-h-full object-contain"
                        skeletonClassName="w-full h-full"
                      />
                    </div>
                    <div className="mt-3 text-center text-[10px] text-muted-foreground font-bold pb-1 uppercase tracking-wider">
                      {item.sku}
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            ) : (
              <div className="w-10 h-10 border rounded-lg bg-muted/40 flex items-center justify-center flex-shrink-0">
                <span className="text-[9px] font-black text-muted-foreground/50">
                  IMG
                </span>
              </div>
            )}
            <div>
              <h3 className="text-lg font-black text-card-foreground">
                {item.sku}
              </h3>
              <p className="text-[10px] text-muted-foreground font-bold uppercase">
                {item.product_name}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap justify-end">
            <div className="bg-secondary text-secondary-foreground px-3 py-1 rounded text-[10px] font-black">
              REQUESTED: {item.requested_qty} {item.uom}
            </div>
            <div className="bg-secondary text-secondary-foreground px-3 py-1 rounded text-[10px] font-black">
              PURCHASED: {item.purchased_qty} {item.uom}
            </div>
            <div
              className={cn(
                "px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest border",
                item.total_grn_qty >= item.purchased_qty && item.purchased_qty > 0
                  ? "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20"
                  : item.total_grn_qty > 0
                    ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20"
                    : "bg-muted text-muted-foreground border-border",
              )}
            >
              GRN DONE: {item.total_grn_qty || 0} / {item.purchased_qty} {item.uom}
            </div>
            <Badge variant="outline" className="text-[9px] font-black">
              {item.tracks.length} vendor{item.tracks.length !== 1 ? "s" : ""}
            </Badge>
            {collapsed ? (
              <ChevronDown className="w-4 h-4 text-muted-foreground ml-1 flex-shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 text-muted-foreground ml-1 flex-shrink-0" />
            )}
          </div>
        </div>
      </button>

      {!collapsed && (
        <div className="p-6 space-y-4">
          {item.tracks.length === 0 ? (
            <div className="flex items-center gap-2 text-muted-foreground justify-center py-6">
              <AlertCircle className="w-4 h-4" />
              <p className="text-sm">No transactions for this item yet.</p>
            </div>
          ) : (
            item.tracks.map((t: any) => (
              <VendorTrack
                key={t.transaction_id}
                track={t}
                onPODownload={onPODownload}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Main Export ───────────────────────────────────────────────────────────────
export function PurchaseListLifecycleTab({
  purchaseListId,
}: {
  purchaseListId: number;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localSearch, setLocalSearch] = useState("");

  const globalSearch = useSearchStore((s) => s.searchTerm);
  const activeSearch = localSearch.trim() || globalSearch.trim();

  useEffect(() => {
    setLoading(true);
    setError(null);
    PurchaseListService.getLifecycle(purchaseListId)
      .then(setData)
      .catch((e) => setError(e?.body?.message || "Failed to load lifecycle data."))
      .finally(() => setLoading(false));
  }, [purchaseListId]);

  const handlePODownload = async (mrId: number) => {
    try {
      const res: any = await MRService.getPODownload(mrId);
      if (res?.po_download_link) window.open(res.po_download_link, "_blank");
    } catch {
      console.error("PO download failed");
    }
  };

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    if (!activeSearch) return items;
    const q = activeSearch.toLowerCase();
    return items.filter(
      (item: any) =>
        (item.sku ?? "").toLowerCase().includes(q) ||
        (item.product_name ?? "").toLowerCase().includes(q),
    );
  }, [data, activeSearch]);

  if (loading)
    return (
      <div className="p-20 flex justify-center">
        <Loader2 className="animate-spin text-primary w-6 h-6" />
      </div>
    );

  if (error)
    return (
      <div className="flex items-center gap-2 text-destructive py-12 justify-center">
        <AlertCircle className="w-5 h-5" />
        <p className="font-semibold">{error}</p>
      </div>
    );

  const allItems = data?.items ?? [];

  if (allItems.length === 0)
    return (
      <div className="text-center py-16 text-muted-foreground">
        <GitBranch className="w-10 h-10 mx-auto mb-3 opacity-30" />
        <p className="font-semibold">No lifecycle data available yet.</p>
        <p className="text-sm mt-1">
          Lifecycle tracking starts once shopping begins.
        </p>
      </div>
    );

  return (
    <div className="space-y-6 py-4">
      {/* Search bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search SKU or product..."
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            className="pl-8 h-8 text-sm bg-background"
          />
          {localSearch && (
            <button
              onClick={() => setLocalSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2"
            >
              <X className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" />
            </button>
          )}
        </div>
        {activeSearch && filteredItems.length !== allItems.length && (
          <span className="text-[11px] text-muted-foreground">
            Showing{" "}
            <span className="font-bold text-foreground">
              {filteredItems.length}
            </span>{" "}
            of {allItems.length} items
          </span>
        )}
        {globalSearch && !localSearch && (
          <span className="text-[11px] text-muted-foreground italic">
            Filtering by navbar search:{" "}
            <span className="font-bold text-primary">"{globalSearch}"</span>
          </span>
        )}
      </div>

      {/* Items */}
      {filteredItems.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Search className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="font-semibold">No items match "{activeSearch}"</p>
        </div>
      ) : (
        <div className="space-y-8">
          {filteredItems.map((item: any) => (
            <SkuCard
              key={item.item_id}
              item={item}
              onPODownload={handlePODownload}
            />
          ))}
        </div>
      )}
    </div>
  );
}
