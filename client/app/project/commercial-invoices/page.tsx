"use client";

import React, { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ExportOrderServices } from "@/middleware/services/project-house/ExportOrderServices";
import { Download, Loader2, FileDown, Search, Filter } from "lucide-react";

export default function CommercialInvoicesDashboard() {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  });
  const [channel, setChannel] = useState("All");
  const [invoices, setInvoices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchInvoices = async () => {
    setIsLoading(true);
    try {
      const response = await ExportOrderServices.getCommercialInvoices(month, channel);
      setInvoices(Array.isArray(response) ? response : []);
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

  const getDownloadUrl = (url: string) => {
    if (!url) return "";
    // If it's a SharePoint or OneDrive URL, append download=1 to force direct download
    if (url.includes("sharepoint.com") || url.includes("onedrive")) {
      return url.includes("?") ? `${url}&download=1` : `${url}?download=1`;
    }
    return url;
  };

  const handleDownloadAll = () => {
    if (invoices.length === 0) {
      toast.error("No invoices found to download");
      return;
    }
    
    let count = 0;
    invoices.forEach((inv, index) => {
      if (inv.commercial_invoice_pdf_url) {
        setTimeout(() => {
          window.open(getDownloadUrl(inv.commercial_invoice_pdf_url), "_blank");
        }, index * 500);
        count++;
      }
    });
    
    toast.success(`Triggered download for ${count} invoices`);
  };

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
        
        <Button 
          onClick={handleDownloadAll}
          className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2"
          disabled={isLoading || invoices.length === 0}
        >
          <FileDown className="h-4 w-4" />
          Download All Invoices
        </Button>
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
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-indigo-500 mx-auto" />
                    <p className="mt-2 text-sm text-zinc-500">Loading invoices...</p>
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center justify-center">
                      <div className="h-12 w-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-3">
                        <FileDown className="h-6 w-6 text-zinc-400" />
                      </div>
                      <p className="text-zinc-600 dark:text-zinc-300 font-medium">No invoices found</p>
                      <p className="text-zinc-500 dark:text-zinc-500 text-sm mt-1">
                        No commercial invoices were generated for the selected criteria.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors">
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
                      {inv.commercial_invoice_pdf_url && (
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/30"
                        >
                          <a href={getDownloadUrl(inv.commercial_invoice_pdf_url)} target="_blank" rel="noreferrer">
                            <Download className="h-4 w-4 mr-2" />
                            Download
                          </a>
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
