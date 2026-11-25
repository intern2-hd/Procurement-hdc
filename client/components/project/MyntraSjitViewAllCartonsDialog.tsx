"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Eye, Printer, Download, ExternalLink, Loader2, FileText, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { MyntraSjitServices } from "@/middleware/services/project-house/MyntraSjitServices";

interface MyntraSjitViewAllCartonsDialogProps {
  open: boolean;
  onClose: (v: boolean) => void;
  fileId: number | string;
  externalOrderNo?: string;
  cartonLabels: Array<{
    id: string | number;
    filename?: string;
    path: string;
  }>;
}

export default function MyntraSjitViewAllCartonsDialog({
  open,
  onClose,
  fileId,
  externalOrderNo,
  cartonLabels,
}: MyntraSjitViewAllCartonsDialogProps) {
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [mergedPdfUrl, setMergedPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      if (mergedPdfUrl) {
        window.URL.revokeObjectURL(mergedPdfUrl);
        setMergedPdfUrl(null);
      }
      return;
    }

    if (fileId) {
      compileMergedPdf();
    }
  }, [open, fileId]);

  const compileMergedPdf = async () => {
    try {
      setLoadingPdf(true);
      const blob = await MyntraSjitServices.viewAllCartonLabels(String(fileId));
      if (blob) {
        const url = window.URL.createObjectURL(blob);
        setMergedPdfUrl(url);
      }
    } catch (err: any) {
      console.error("Failed to compile merged carton labels:", err);
      toast.error(err?.body?.message || "Could not compile all labels into a single PDF");
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleOpenInNewTab = () => {
    if (mergedPdfUrl) {
      window.open(mergedPdfUrl, "_blank");
    } else {
      toast.error("PDF is still compiling or unavailable");
    }
  };

  const handleDownload = () => {
    if (!mergedPdfUrl) return;
    const a = document.createElement("a");
    a.href = mergedPdfUrl;
    a.download = `Carton_Labels_${externalOrderNo || fileId}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col bg-white dark:bg-gray-950 border border-gray-150 dark:border-gray-800 shadow-2xl rounded-3xl overflow-hidden p-0 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <DialogHeader className="p-6 bg-gradient-to-r from-blue-50/50 via-indigo-50/30 to-purple-50/50 dark:from-gray-900 dark:to-gray-950 border-b border-gray-100 dark:border-gray-800">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <DialogTitle className="text-2xl font-bold tracking-tight bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400 bg-clip-text text-transparent">
                  All Carton Labels
                </DialogTitle>
                <Badge variant="secondary" className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                  {cartonLabels.length} {cartonLabels.length === 1 ? "Carton" : "Cartons"}
                </Badge>
              </div>
              <DialogDescription className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {externalOrderNo ? (
                  <span>PO / Order: <b className="font-mono text-gray-800 dark:text-gray-200">{externalOrderNo}</b> — All carton shipping labels combined for 1-click batch printing.</span>
                ) : (
                  "All carton shipping labels combined for 1-click batch printing."
                )}
              </DialogDescription>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownload}
                disabled={!mergedPdfUrl || loadingPdf}
                className="h-8 text-xs font-semibold rounded-xl border-gray-200 dark:border-gray-800 gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </Button>
              <Button
                size="sm"
                onClick={handleOpenInNewTab}
                disabled={!mergedPdfUrl || loadingPdf}
                className="h-8 text-xs font-semibold rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white gap-1.5 shadow-sm shadow-blue-500/20"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Open in Tab
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loadingPdf ? (
            <div className="h-[60vh] flex flex-col items-center justify-center space-y-3 bg-gray-50/50 dark:bg-gray-900/30 rounded-2xl border border-dashed border-gray-200 dark:border-gray-800">
              <Loader2 className="w-8 h-8 text-blue-600 dark:text-blue-400 animate-spin" />
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                Compiling all {cartonLabels.length} carton labels into a single printable document...
              </p>
              <p className="text-xs text-gray-400">
                Please wait a moment while the labels are merged.
              </p>
            </div>
          ) : mergedPdfUrl ? (
            <div className="space-y-4">
              <div className="w-full h-[62vh] rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-900 shadow-inner">
                <iframe
                  src={mergedPdfUrl}
                  title="All Carton Labels Preview"
                  className="w-full h-full border-0"
                />
              </div>

              {/* Individual Carton Labels Overview */}
              <div className="border border-gray-150 dark:border-gray-800 rounded-2xl p-4 bg-gray-50/50 dark:bg-gray-900/30 space-y-2">
                <div className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                  Included Labels ({cartonLabels.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {cartonLabels.map((l, idx) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between p-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-xs"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <CheckCircle2 className="w-3.5 h-3.5 text-green-600 shrink-0" />
                        <span className="truncate font-medium text-gray-700 dark:text-gray-300">
                          {l.filename || `Carton ${idx + 1}`}
                        </span>
                      </div>
                      <a
                        href={l.path}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400 font-semibold flex items-center gap-0.5 ml-2 shrink-0"
                      >
                        Single <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-[50vh] flex flex-col items-center justify-center space-y-3 bg-red-50/30 dark:bg-red-950/20 rounded-2xl border border-red-200 dark:border-red-900/50 p-6 text-center">
              <FileText className="w-10 h-10 text-red-500" />
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                Could not compile merged PDF
              </p>
              <p className="text-xs text-gray-500 max-w-md">
                You can still view and print each carton label individually from the list below:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-lg mt-2">
                {cartonLabels.map((l, idx) => (
                  <a
                    key={l.id}
                    href={l.path}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-xs font-semibold text-blue-600 hover:bg-blue-50"
                  >
                    <span className="truncate">{l.filename || `Carton ${idx + 1}`}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="p-4 bg-gray-50/50 dark:bg-gray-950/50 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500">
            Tip: Press <kbd className="px-1.5 py-0.5 bg-gray-200 dark:bg-gray-800 rounded text-[10px] font-mono">Ctrl + P</kbd> inside the viewer or in the opened tab to print all carton labels.
          </p>
          <Button
            variant="outline"
            onClick={() => onClose(false)}
            className="rounded-xl border-gray-200 dark:border-gray-800 text-xs font-semibold"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
