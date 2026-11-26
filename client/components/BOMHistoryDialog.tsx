"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Loader2, History, AlertCircle, ArrowRight, UserCheck } from "lucide-react";
import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService";
import { format } from "date-fns";

interface BOMHistoryEntry {
  id: number;
  parent_id: number;
  parent_sku?: string;
  component_id?: number;
  component_sku: string;
  component_name?: string;
  action: string;
  action_source: string;
  context_id?: string;
  performed_by_id?: number;
  performed_by_name?: string;
  performed_by_email?: string;
  performed_at?: string;
  old_data?: Record<string, any>;
  new_data?: Record<string, any>;
  remarks?: string;
}

interface BOMHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: number;
  parentSku?: string;
}

export default function BOMHistoryDialog({
  open,
  onOpenChange,
  productId,
  parentSku,
}: BOMHistoryDialogProps) {
  const [history, setHistory] = useState<BOMHistoryEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !productId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    ProductBomingService.getBomHistory(productId)
      .then((data: any) => {
        if (isMounted) {
          setHistory(Array.isArray(data) ? data : []);
        }
      })
      .catch((err: any) => {
        if (isMounted) {
          console.error("Failed to load BOM history:", err);
          setError(err?.message || "Failed to load BOM history");
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, productId]);

  const getActionBadge = (action: string) => {
    switch (action?.toUpperCase()) {
      case "CREATED":
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-100">
            Added
          </Badge>
        );
      case "DELETED":
        return (
          <Badge className="bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-100">
            Deleted
          </Badge>
        );
      case "UPDATED":
        return (
          <Badge className="bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100">
            Updated
          </Badge>
        );
      case "MIGRATED":
        return (
          <Badge className="bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-100">
            Migrated
          </Badge>
        );
      default:
        return <Badge variant="secondary">{action}</Badge>;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-6">
        <DialogHeader className="pb-3 border-b">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
              <History className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold">
                BOM Change History
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Audit trail for SKU: <span className="font-semibold text-foreground">{parentSku || `#${productId}`}</span>
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pt-4 pr-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm">Loading change history...</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-rose-500">
              <AlertCircle className="h-8 w-8" />
              <p className="text-sm font-medium">{error}</p>
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground space-y-2">
              <History className="h-10 w-10 mx-auto text-slate-300" />
              <p className="text-sm font-medium">No BOM changes recorded yet.</p>
              <p className="text-xs text-slate-400">
                Future edits, additions, and deletions will appear here with user accountability.
              </p>
            </div>
          ) : (
            <div className="divide-y border rounded-xl overflow-hidden bg-card">
              {history.map((item) => {
                const formattedDate = item.performed_at
                  ? format(new Date(item.performed_at), "dd MMM yyyy, hh:mm a")
                  : "N/A";

                return (
                  <div key={item.id} className="p-4 hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {getActionBadge(item.action)}
                          <span className="font-bold font-mono text-sm">
                            {item.component_sku}
                          </span>
                          {item.component_name && (
                            <span className="text-xs text-muted-foreground truncate max-w-[280px]">
                              ({item.component_name})
                            </span>
                          )}
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                            {item.action_source}
                          </span>
                        </div>

                        {/* Details diff */}
                        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-lg border mt-2 space-y-1">
                          {item.action === "UPDATED" && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span>Quantity:</span>
                              <span className="line-through text-rose-600">
                                {item.old_data?.qty_per_unit ?? "N/A"}
                              </span>
                              <ArrowRight className="h-3 w-3 text-slate-400" />
                              <span className="font-bold text-emerald-700">
                                {item.new_data?.qty_per_unit ?? "N/A"}
                              </span>
                              {item.new_data?.uom && (
                                <span className="text-slate-400">({item.new_data.uom})</span>
                              )}
                              {item.old_data?.level !== item.new_data?.level && (
                                <span className="ml-2 text-slate-500">
                                  Level: {item.old_data?.level} → {item.new_data?.level}
                                </span>
                              )}
                            </div>
                          )}

                          {item.action === "CREATED" && (
                            <div>
                              <span>Added with Quantity: </span>
                              <span className="font-bold text-emerald-700">
                                {item.new_data?.qty_per_unit ?? "N/A"}
                              </span>
                              {item.new_data?.uom && (
                                <span className="text-slate-400"> ({item.new_data.uom})</span>
                              )}
                              {item.new_data?.level && (
                                <span className="text-slate-400"> | Level {item.new_data.level}</span>
                              )}
                            </div>
                          )}

                          {item.action === "DELETED" && (
                            <div>
                              <span className="text-rose-600 font-medium">Removed from BOM. </span>
                              <span>Previous Quantity was: </span>
                              <span className="font-semibold">
                                {item.old_data?.qty_per_unit ?? "N/A"} {item.old_data?.uom || ""}
                              </span>
                              {item.old_data?.level && (
                                <span className="text-slate-400"> (Level {item.old_data.level})</span>
                              )}
                            </div>
                          )}

                          {item.action === "MIGRATED" && (
                            <div>
                              <span>Migrated Quantity: </span>
                              <span className="font-semibold">
                                {item.new_data?.qty_per_unit ?? "N/A"} {item.new_data?.uom || ""}
                              </span>
                            </div>
                          )}

                          {item.remarks && (
                            <div className="text-[11px] text-slate-500 italic pt-0.5">
                              Note: {item.remarks}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* User & Timestamp */}
                      <div className="text-right text-xs shrink-0 space-y-1">
                        <div className="flex items-center justify-end gap-1 font-semibold text-slate-700 dark:text-slate-200">
                          <UserCheck className="h-3.5 w-3.5 text-indigo-500" />
                          <span>{item.performed_by_name || "System"}</span>
                        </div>
                        {item.performed_by_email && (
                          <div className="text-[11px] text-muted-foreground">
                            {item.performed_by_email}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400 font-mono">
                          {formattedDate}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
