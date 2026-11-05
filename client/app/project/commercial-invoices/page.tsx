"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { ExportOrderServices } from "@/middleware/services/project-house/ExportOrderServices";
import {
  Download,
  Loader2,
  FileDown,
  Search,
  Filter,
  Archive,
  FileText,
  ChevronDown,
  ExternalLink,
  CheckSquare,
  X,
} from "lucide-react";

export default function CommercialInvoicesDashboard() {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
      2,
      "0",
    )}`;
  });
  const [channel, setChannel] = useState("All");
  const [invoices, setInvoices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<any>(null);
  const [isDownloadingBulk, setIsDownloadingBulk] = useState<
    "zip" | "individual" | null
  >(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const fetchInvoices = async () => {
    setIsLoading(true);
    try {
      const response = await ExportOrderServices.getCommercialInvoices(
        month,
        channel,
      );
      setInvoices(Array.isArray(response) ? response : []);
      setSelectedIds([]); // Reset selection on refetch
    } catch (error) {
      console.error("Failed to fetch commercial invoices:", error);
      toast.error("Failed to fetch commercial invoices");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [month, channel]);

  // Invoices that have a valid PDF url
  const validInvoices = useMemo(
    () => invoices.filter((inv) => !!inv.commercial_invoice_pdf_url),
    [invoices],
  );

  // Selected invoices that are downloadable
  const selectedInvoices = useMemo(
    () => validInvoices.filter((inv) => selectedIds.includes(inv.id)),
    [validInvoices, selectedIds],
  );

  const isAllSelected =
    validInvoices.length > 0 && selectedInvoices.length === validInvoices.length;
  const isPartiallySelected =
    selectedInvoices.length > 0 && selectedInvoices.length < validInvoices.length;

  const handleSelectAll = (checked: boolean | "indeterminate") => {
    if (checked === true) {
      setSelectedIds(validInvoices.map((inv) => inv.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectRow = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.style.display = "none";
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    }, 1000);
  };

  const getInvoiceFilename = (inv: any) => {
    const identifier =
      inv.commercial_invoice_number || inv.external_order_number || inv.id;
    return `Commercial_Invoice_${identifier}.pdf`.replace(/[/\\?%*:|"<>]/g, "_");
  };

  // Direct download for a single invoice
  const handleDownloadSingle = async (inv: any) => {
    if (!inv.commercial_invoice_pdf_url) {
      toast.error("No invoice PDF available for download");
      return;
    }

    const filename = getInvoiceFilename(inv);
    setDownloadingId(inv.id);
    try {
      const downloadApiUrl = `/api/download-file?url=${encodeURIComponent(
        inv.commercial_invoice_pdf_url,
      )}&filename=${encodeURIComponent(filename)}`;

      const response = await fetch(downloadApiUrl);
      if (!response.ok) {
        throw new Error(`Server returned status ${response.status}`);
      }
      const blob = await response.blob();
      triggerBlobDownload(blob, filename);
      toast.success(`Downloaded ${filename}`);
    } catch (error: any) {
      console.error("Direct download failed:", error);
      toast.error("Failed to download invoice directly");
    } finally {
      setDownloadingId(null);
    }
  };

  // Bulk download as ZIP
  const handleBulkDownloadZip = async (targetInvoices: any[]) => {
    if (targetInvoices.length === 0) {
      toast.error("No downloadable invoices selected");
      return;
    }

    setIsDownloadingBulk("zip");
    const count = targetInvoices.length;
    const toastId = toast.loading(
      `Preparing ZIP archive for ${count} invoice${count > 1 ? "s" : ""}...`,
    );

    try {
      const files = targetInvoices.map((inv) => ({
        url: inv.commercial_invoice_pdf_url,
        filename: getInvoiceFilename(inv),
      }));

      const isPartial = count < validInvoices.length;
      const zipFilename = isPartial
        ? `Commercial_Invoices_Selected_${count}.zip`
        : `Commercial_Invoices_${month || "export"}.zip`;

      const response = await fetch("/api/download-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files, zipFilename }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || "Failed to generate ZIP");
      }

      const blob = await response.blob();
      triggerBlobDownload(blob, zipFilename);
      toast.success(`Successfully downloaded ${zipFilename} (${count} invoices)`, {
        id: toastId,
      });
    } catch (error: any) {
      console.error("ZIP download failed:", error);
      toast.error(`Failed to download ZIP: ${error?.message || "Unknown error"}`, {
        id: toastId,
      });
    } finally {
      setIsDownloadingBulk(null);
    }
  };

  // Bulk download as individual separate PDFs
  const handleBulkDownloadIndividual = async (targetInvoices: any[]) => {
    if (targetInvoices.length === 0) {
      toast.error("No downloadable invoices selected");
      return;
    }

    setIsDownloadingBulk("individual");
    const total = targetInvoices.length;
    const toastId = toast.loading(
      `Starting direct download of ${total} invoice${total > 1 ? "s" : ""}...`,
    );

    try {
      let successCount = 0;
      for (let i = 0; i < total; i++) {
        const inv = targetInvoices[i];
        const filename = getInvoiceFilename(inv);
        toast.loading(`Downloading ${i + 1} of ${total}: ${filename}...`, {
          id: toastId,
        });

        try {
          const downloadApiUrl = `/api/download-file?url=${encodeURIComponent(
            inv.commercial_invoice_pdf_url,
          )}&filename=${encodeURIComponent(filename)}`;

          const res = await fetch(downloadApiUrl);
          if (res.ok) {
            const blob = await res.blob();
            triggerBlobDownload(blob, filename);
            successCount++;
          }
        } catch (err) {
          console.error(`Failed downloading ${filename}:`, err);
        }

        // Small delay between downloads so the browser handles each cleanly
        if (i < total - 1) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      toast.success(
        `Successfully downloaded ${successCount} invoice${
          successCount > 1 ? "s" : ""
        } directly`,
        {
          id: toastId,
        },
      );
    } catch (error: any) {
      console.error("Individual downloads failed:", error);
      toast.error("Failed while downloading individual invoices", { id: toastId });
    } finally {
      setIsDownloadingBulk(null);
    }
  };

  const hasSelection = selectedInvoices.length > 0;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Commercial Invoices
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            View and download commercial invoices for export orders.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasSelection && (
            <div className="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 rounded-lg px-3 py-1.5 animate-in fade-in">
              <Badge
                variant="secondary"
                className="bg-indigo-600 text-white hover:bg-indigo-600 text-xs"
              >
                {selectedInvoices.length} selected
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds([])}
                className="h-6 px-1.5 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Clear
              </Button>
            </div>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 shadow-sm"
                disabled={
                  isLoading || validInvoices.length === 0 || !!isDownloadingBulk
                }
              >
                {isDownloadingBulk ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                {isDownloadingBulk === "zip"
                  ? "Creating ZIP..."
                  : isDownloadingBulk === "individual"
                    ? "Downloading..."
                    : hasSelection
                      ? `Download Selected (${selectedInvoices.length})`
                      : `Download All Invoices (${validInvoices.length})`}
                <ChevronDown className="h-4 w-4 opacity-70 ml-1" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-68 p-1">
              {hasSelection ? (
                <>
                  <div className="px-2 py-1.5 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    Selected Items ({selectedInvoices.length})
                  </div>
                  <DropdownMenuItem
                    onClick={() => handleBulkDownloadZip(selectedInvoices)}
                    disabled={!!isDownloadingBulk}
                    className="cursor-pointer flex items-start gap-2.5 p-2 rounded-md"
                  >
                    <Archive className="h-4 w-4 text-indigo-500 mt-0.5 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-medium text-xs text-zinc-900 dark:text-zinc-100">
                        Download Selected as ZIP
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Packs {selectedInvoices.length} invoices into a ZIP
                      </span>
                    </div>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => handleBulkDownloadIndividual(selectedInvoices)}
                    disabled={!!isDownloadingBulk}
                    className="cursor-pointer flex items-start gap-2.5 p-2 rounded-md mt-1"
                  >
                    <FileText className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-medium text-xs text-zinc-900 dark:text-zinc-100">
                        Download Selected as Separate PDFs
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Directly saves {selectedInvoices.length} PDFs to disk
                      </span>
                    </div>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator className="my-1" />

                  <div className="px-2 py-1.5 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    All Items ({validInvoices.length})
                  </div>
                  <DropdownMenuItem
                    onClick={() => handleBulkDownloadZip(validInvoices)}
                    disabled={!!isDownloadingBulk}
                    className="cursor-pointer flex items-start gap-2.5 p-2 rounded-md"
                  >
                    <Archive className="h-4 w-4 text-zinc-400 mt-0.5 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-medium text-xs text-zinc-700 dark:text-zinc-300">
                        Download All as ZIP
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Single archive with all {validInvoices.length} invoices
                      </span>
                    </div>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => handleBulkDownloadIndividual(validInvoices)}
                    disabled={!!isDownloadingBulk}
                    className="cursor-pointer flex items-start gap-2.5 p-2 rounded-md mt-1"
                  >
                    <FileText className="h-4 w-4 text-zinc-400 mt-0.5 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-medium text-xs text-zinc-700 dark:text-zinc-300">
                        Download All Separate PDFs
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Directly saves all {validInvoices.length} files
                      </span>
                    </div>
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem
                    onClick={() => handleBulkDownloadZip(validInvoices)}
                    disabled={!!isDownloadingBulk}
                    className="cursor-pointer flex items-start gap-2.5 p-2 rounded-md"
                  >
                    <Archive className="h-4 w-4 text-indigo-500 mt-0.5 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-medium text-xs text-zinc-900 dark:text-zinc-100">
                        Download as ZIP (Recommended)
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Single compressed file with all {validInvoices.length}{" "}
                        invoices
                      </span>
                    </div>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => handleBulkDownloadIndividual(validInvoices)}
                    disabled={!!isDownloadingBulk}
                    className="cursor-pointer flex items-start gap-2.5 p-2 rounded-md mt-1"
                  >
                    <FileText className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-medium text-xs text-zinc-900 dark:text-zinc-100">
                        Download Separate PDFs
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Directly saves each PDF to your computer
                      </span>
                    </div>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Card className="dark:bg-zinc-900/50 border dark:border-zinc-800 shadow-sm">
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="w-full sm:w-auto space-y-1">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                Select Month
              </label>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full sm:w-[200px] h-10 px-3 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="w-full sm:w-auto space-y-1">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                Channel Filter
              </label>
              <div className="relative">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full sm:w-[250px] h-10 pl-9 pr-8 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 appearance-none"
                >
                  <option value="All">All Export Channels</option>
                  <option value="Export-orders">Export-orders</option>
                  <option value="Exports-Exclusive">Exports-Exclusive</option>
                </select>
              </div>
            </div>

            <div className="w-full sm:w-auto self-end">
              <Button
                variant="outline"
                onClick={fetchInvoices}
                disabled={isLoading}
                className="w-full sm:w-auto h-10"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Search className="h-4 w-4 mr-2" />
                )}
                Refresh
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="dark:bg-zinc-900 border dark:border-zinc-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 dark:text-zinc-400 text-xs uppercase font-semibold">
              <tr>
                <th className="px-4 py-4 w-12 text-center">
                  <Checkbox
                    checked={
                      isAllSelected
                        ? true
                        : isPartiallySelected
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={handleSelectAll}
                    disabled={validInvoices.length === 0}
                    aria-label="Select all downloadable invoices"
                  />
                </th>
                <th className="px-6 py-4 whitespace-nowrap">External Order No</th>
                <th className="px-6 py-4 whitespace-nowrap">Currency</th>
                <th className="px-6 py-4 whitespace-nowrap">Invoice Number</th>
                <th className="px-6 py-4 whitespace-nowrap">Channel</th>
                <th className="px-6 py-4 whitespace-nowrap">Uploaded At</th>
                <th className="px-6 py-4 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-indigo-500 mx-auto" />
                    <p className="mt-2 text-sm text-zinc-500">
                      Loading invoices...
                    </p>
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center justify-center">
                      <div className="h-12 w-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-3">
                        <FileDown className="h-6 w-6 text-zinc-400" />
                      </div>
                      <p className="text-zinc-600 dark:text-zinc-300 font-medium">
                        No invoices found
                      </p>
                      <p className="text-zinc-500 dark:text-zinc-500 text-sm mt-1">
                        No commercial invoices were generated for the selected
                        criteria.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const hasPdf = !!inv.commercial_invoice_pdf_url;
                  const isSelected = selectedIds.includes(inv.id);

                  return (
                    <tr
                      key={inv.id}
                      className={`transition-colors ${
                        isSelected
                          ? "bg-indigo-50/60 dark:bg-indigo-950/25"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-800/30"
                      }`}
                    >
                      <td className="px-4 py-4 text-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => handleSelectRow(inv.id)}
                          disabled={!hasPdf}
                          aria-label={`Select invoice ${
                            inv.external_order_number || inv.id
                          }`}
                        />
                      </td>
                      <td className="px-6 py-4 font-medium text-zinc-900 dark:text-zinc-100">
                        {inv.external_order_number || "-"}
                      </td>
                      <td className="px-6 py-4">
                        {inv.currency ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 border border-orange-200 dark:border-orange-800">
                            {inv.currency.toUpperCase()}
                          </span>
                        ) : (
                          <span className="text-zinc-400">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {inv.commercial_invoice_number ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400">
                            {inv.commercial_invoice_number}
                          </span>
                        ) : (
                          <span className="text-zinc-400 italic">Not set</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300">
                          {inv.channel || "-"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-zinc-500 dark:text-zinc-400">
                        {inv.uploaded_at || "-"}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {hasPdf ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDownloadSingle(inv)}
                              disabled={downloadingId === inv.id}
                              className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/30"
                              title="Direct Download PDF"
                            >
                              {downloadingId === inv.id ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                              ) : (
                                <Download className="h-4 w-4 mr-1.5" />
                              )}
                              Download
                            </Button>

                            <Button
                              variant="ghost"
                              size="icon"
                              asChild
                              className="h-8 w-8 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                              title="Preview in new tab"
                            >
                              <a
                                href={inv.commercial_invoice_pdf_url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400 italic">
                            No PDF
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
