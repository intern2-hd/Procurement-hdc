"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { MRService } from "@/middleware/services/procurement/MRService";
import {
  Mail,
  Send,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Package,
  Layers,
  ExternalLink,
} from "lucide-react";

interface JobWorkMaterialEmailDialogProps {
  mrid: number;
  poNumber?: string;
  vendorName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function JobWorkMaterialEmailDialog({
  mrid,
  poNumber,
  vendorName,
  open,
  onOpenChange,
  onSuccess,
}: JobWorkMaterialEmailDialogProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [statusData, setStatusData] = useState<any>(null);
  const [customNote, setCustomNote] = useState("");

  useEffect(() => {
    if (open && mrid) {
      loadStatus();
    }
  }, [open, mrid]);

  const loadStatus = async () => {
    setIsLoading(true);
    try {
      const res = await MRService.getJobWorkMaterialStatus(mrid);
      setStatusData(res);
    } catch (err: any) {
      console.error("Failed to load Job Work status:", err);
      toast.error("Could not load Job Work status. You can still send the reminder email.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async () => {
    setIsSending(true);
    try {
      const res = await MRService.sendJobWorkMaterialReminderEmail(mrid, {
        note: customNote,
      });
      toast.success(
        res?.message ||
          "Material issue request email sent to Prahlad, Inventory & Bhuvi ✓"
      );
      setCustomNote("");
      onOpenChange(false);
      if (onSuccess) onSuccess();
    } catch (err: any) {
      console.error("Failed to send material issue email:", err);
      toast.error(
        err?.body?.message || err?.message || "Failed to send material issue reminder email."
      );
    } finally {
      setIsSending(false);
    }
  };

  const plans = statusData?.plans || [];
  const recipients = statusData?.default_recipients || [
    "prahlad@hairdramacompany.com",
    "inv.ahmd@hairdramacompany.com",
    "bhuvi@hairdramacompany.com",
  ];
  const ccList = statusData?.default_cc || ["utsav@hairdramacompany.com"];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold flex items-center gap-2">
                Send Material Issue Request
                <Badge variant="outline" className="border-amber-400 text-amber-800 bg-amber-50 text-xs">
                  PO Release Blocker
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Notify Prahlad (Warehouse), Inventory Team & Bhuvi (Production) to issue raw materials so PO can be released.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2">
            <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
            <p className="text-sm">Fetching Job Work Plan details...</p>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {/* Status summary banner */}
            <div className="p-3.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span>Materials must be &quot;Final Issued&quot; before releasing PO</span>
              </div>
              <p className="text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
                Raw materials are required for the vendor to start work. In our workflow, PO upload and official release are blocked until all materials in the linked Job Work Plan are marked as <strong>Final Issued</strong>.
              </p>
            </div>

            {/* MR & Job Work Plan Info */}
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border">
              <div>
                <span className="text-muted-foreground">MR ID:</span>{" "}
                <strong className="text-foreground">#{mrid}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">PO Number:</span>{" "}
                <strong className="text-foreground">{poNumber || "Draft / Pending"}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Vendor:</span>{" "}
                <strong className="text-foreground">{vendorName || "Assigned Vendor"}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Location:</span>{" "}
                <strong className="text-foreground">{statusData?.location || "Ahmedabad"}</strong>
              </div>
            </div>

            {/* Linked Plans list */}
            {plans.length > 0 ? (
              <div className="space-y-2">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" /> Linked Job Work Plans ({plans.length})
                </Label>
                {plans.map((p: any) => (
                  <div
                    key={p.id}
                    className="border rounded-md p-3 bg-white dark:bg-slate-950 space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs">Plan #{p.id}: {p.plan_name}</span>
                        {p.pr_id && (
                          <Badge variant="outline" className="text-[10px]">
                            PR #{p.pr_id}
                          </Badge>
                        )}
                      </div>
                      <a
                        href={`/worker-task-master/job-work-plan/${p.id}?tab=raw-material`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-blue-600 hover:text-blue-800 flex items-center gap-1"
                      >
                        View Plan <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    {/* Items table */}
                    <div className="rounded border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold">
                          <tr>
                            <th className="p-1.5 px-2">SKU</th>
                            <th className="p-1.5 px-2">Product</th>
                            <th className="p-1.5 px-2 text-right">Qty</th>
                            <th className="p-1.5 px-2 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-900">
                          {p.items?.map((it: any) => {
                            const isFinal =
                              it.material_issue_status === "Final Issued" ||
                              it.material_issue_status === "Final_Issued";
                            return (
                              <tr key={it.id}>
                                <td className="p-1.5 px-2 font-mono font-medium">{it.sku || `Item #${it.id}`}</td>
                                <td className="p-1.5 px-2 text-muted-foreground truncate max-w-[180px]">{it.product_name || "—"}</td>
                                <td className="p-1.5 px-2 text-right font-medium">{it.qty}</td>
                                <td className="p-1.5 px-2 text-center">
                                  {isFinal ? (
                                    <Badge className="bg-emerald-600 text-white text-[10px] py-0 px-1.5">
                                      Final Issued ✓
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="border-amber-400 bg-amber-50 text-amber-800 text-[10px] py-0 px-1.5">
                                      {it.material_issue_status || "Pending"}
                                    </Badge>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border border-dashed rounded-md p-3.5 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200">
                <div className="font-semibold flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-amber-600" />
                  <span>No Job Work Plan linked to PR yet</span>
                </div>
                <p className="text-muted-foreground mt-1">
                  PR #{statusData?.pr_ids?.join(", #") || "—"} has not been attached to an active Job Work Plan. Sending this email will prompt Prahlad & Bhuvi to create the plan and issue raw materials for this job.
                </p>
              </div>
            )}

            {/* Recipients summary */}
            <div className="space-y-1.5 bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg border text-xs">
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">To:</span>{" "}
                <span className="font-mono text-muted-foreground">
                  {recipients.join(", ")}
                </span>
                <span className="ml-1 text-slate-500 font-sans">(Prahlad, Inventory, Bhuvi)</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">CC:</span>{" "}
                <span className="font-mono text-muted-foreground">
                  {ccList.join(", ")}
                </span>
              </div>
            </div>

            {/* Custom Note textarea */}
            <div className="space-y-1.5">
              <Label htmlFor="custom-note" className="text-xs font-semibold">
                Add Note / Message (Optional):
              </Label>
              <Textarea
                id="custom-note"
                placeholder="e.g. Vendor needs raw materials dispatched by tomorrow morning to meet the delivery deadline..."
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                rows={3}
                className="text-xs resize-none"
              />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isSending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSend}
            disabled={isSending || isLoading}
            className="bg-amber-600 hover:bg-amber-700 text-white font-semibold gap-1.5"
          >
            {isSending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Sending Email...
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                Send Request Email
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
