"use client";

import { useState, useRef } from "react";
import { toast } from "sonner";
import { withAuth } from "@/components/auth/withAuth";
import { PackingService } from "@/middleware/services/warehouse/PackingService";
import {
  Search,
  FileText,
  Mail,
  Calendar,
  Maximize2,
  Image as ImageIcon,
  CheckCircle,
  Clock,
  XCircle,
  ChevronRight,
  Filter,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

function EnquiryPage() {
  const [activeTab, setActiveTab] = useState("enquiry");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [reportData, setReportData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const [dateRange, setDateRange] = useState({
    start: new Date().toISOString().split("T")[0],
    end: new Date().toISOString().split("T")[0],
  });

  const handleOrderSearch = async (e?: any) => {
    if (e?.key && e.key !== "Enter") return;
    if (!query.trim()) return;

    setLoading(true);
    try {
      const data = await PackingService.getOrderEnquiry(query.trim());
      setResults(data);
      toast.success("Order Details Loaded");
    } catch (err: any) {
      toast.error(err.message || "Order not found");
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleFetchReport = async () => {
    setLoading(true);
    try {
      const data = await PackingService.getImageIssueReport(
        dateRange.start,
        dateRange.end,
      );

      const sortedData = data.sort((a: any, b: any) => {
        if (a.issue === "wrong" && b.issue !== "wrong") return -1;
        return a.issue === "missing" && b.issue === "wrong" ? 1 : 0;
      });

      setReportData(sortedData);
      toast.success(`Found ${data.length} issues`);
    } catch (err: any) {
      toast.error("Failed to load report");
    } finally {
      setLoading(false);
    }
  };

  const handleEmailReport = async () => {
    if (reportData.length === 0) return toast.error("No data to email!");
    setEmailLoading(true);
    try {
      await PackingService.sendReportEmail({
        start: dateRange.start,
        end: dateRange.end,
        sku_data: reportData,
      });
      toast.success("Report emailed to Production team!");
    } catch (err: any) {
      toast.error("Failed to send email");
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-8">
        <header>
          <h1 className="text-3xl font-black tracking-tight text-primary">
            Packing Dashboard
          </h1>
          <p className="text-muted-foreground font-medium">
            Track order lifecycles and manage catalog image health.
          </p>
        </header>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-sm grid-cols-2 bg-muted/50 p-1 rounded-xl">
            <TabsTrigger value="enquiry" className="rounded-lg font-bold">
              Order Enquiry
            </TabsTrigger>
            <TabsTrigger value="report" className="rounded-lg font-bold">
              Image Report
            </TabsTrigger>
          </TabsList>

          {/* --- TAB: ORDER ENQUIRY --- */}
          <TabsContent
            value="enquiry"
            className="mt-6 space-y-6 animate-in fade-in slide-in-from-bottom-2"
          >
            <div className="flex gap-2 p-2 bg-card border-2 shadow-xl rounded-2xl">
              <div className="flex-1 flex items-center px-4">
                <Search className="w-5 h-5 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleOrderSearch}
                  placeholder="Scan AWB or Type Order Number..."
                  className="flex-1 bg-transparent border-none outline-none px-4 py-3 font-mono text-lg"
                  autoFocus
                />
              </div>
              <button
                onClick={handleOrderSearch}
                disabled={loading}
                className="bg-primary text-primary-foreground px-10 py-3 rounded-xl font-black uppercase tracking-tight transition-all hover:opacity-90 active:scale-95"
              >
                {loading ? "Searching..." : "Track Order"}
              </button>
            </div>

            <div className="space-y-4">
              {results.map((order, idx) => (
                <div
                  key={idx}
                  className="bg-card border-2 rounded-[2rem] overflow-hidden shadow-sm"
                >
                  <div className="p-6 bg-muted/30 border-b flex justify-between items-center">
                    <div className="flex gap-8">
                      <div>
                        <span className="text-[10px] font-black uppercase text-muted-foreground block mb-1">
                          Order No
                        </span>
                        <p className="font-mono font-black text-primary text-lg leading-none">
                          {order.order_no}
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] font-black uppercase text-muted-foreground block mb-1">
                          AWB / AWB Barcode
                        </span>
                        <p className="font-mono font-bold text-muted-foreground leading-none">
                          {order.barcode}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 px-4 py-2 bg-green-500/10 text-green-600 rounded-xl border-2 border-green-500/20">
                      <CheckCircle className="w-4 h-4" />
                      <span className="text-xs font-black uppercase tracking-tight">
                        {order.qc_done_at}
                      </span>
                    </div>
                  </div>
                  <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {order.items.map((item: any, i: number) => (
                      <div
                        key={i}
                        className="flex items-center gap-4 p-4 border-2 rounded-2xl bg-background hover:border-primary/30 transition-colors"
                      >
                        <div
                          className="h-16 w-16 bg-muted rounded-xl overflow-hidden flex-shrink-0 cursor-zoom-in border shadow-inner"
                          onClick={() => item.image && setZoomedImage(item.image)}
                        >
                          {item.image ? (
                            <img
                              src={item.image}
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center bg-muted text-[10px] font-bold">
                              NO IMG
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-mono font-black text-xs text-primary truncate">
                            {item.sku}
                          </p>
                          <p className="text-[10px] font-medium text-muted-foreground truncate mb-1">
                            {item.name}
                          </p>
                          <div className="inline-block px-2 py-0.5 bg-muted rounded-md font-black text-[10px]">
                            QTY: {item.qty}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* --- TAB: IMAGE REPORT (REFINED UI) --- */}
          <TabsContent
            value="report"
            className="mt-6 space-y-6 animate-in fade-in slide-in-from-bottom-2"
          >
            {/* Compact Row Controls */}
            <div className="bg-card border-2 rounded-[2rem] p-3 shadow-xl flex flex-col md:flex-row items-center gap-3">
              <div className="flex flex-1 items-center gap-2 w-full md:w-auto">
                <div className="flex-1 relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <input
                    type="date"
                    value={dateRange.start}
                    onChange={(e) =>
                      setDateRange({ ...dateRange, start: e.target.value })
                    }
                    className="w-full bg-muted/50 border-none pl-11 pr-4 py-3 rounded-xl font-bold text-sm focus:ring-2 focus:ring-primary outline-none"
                  />
                </div>
                <div className="text-muted-foreground font-black text-xs px-1">
                  TO
                </div>
                <div className="flex-1 relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <input
                    type="date"
                    value={dateRange.end}
                    onChange={(e) =>
                      setDateRange({ ...dateRange, end: e.target.value })
                    }
                    className="w-full bg-muted/50 border-none pl-11 pr-4 py-3 rounded-xl font-bold text-sm focus:ring-2 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2 w-full md:w-auto">
                <button
                  onClick={handleFetchReport}
                  disabled={loading}
                  className="flex-1 md:flex-none bg-primary text-primary-foreground px-8 py-3 rounded-xl font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all shadow-lg shadow-primary/20"
                >
                  <Filter className="w-3.5 h-3.5" />
                  {loading ? "..." : "Get Report"}
                </button>

                {reportData.length > 0 && (
                  <button
                    onClick={handleEmailReport}
                    disabled={emailLoading}
                    className="flex-1 md:flex-none bg-green-600 text-white px-8 py-3 rounded-xl font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2 hover:bg-green-700 active:scale-95 transition-all shadow-lg shadow-green-500/20"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {emailLoading ? "..." : "Email Team"}
                  </button>
                )}
              </div>
            </div>

            {/* Grid View */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {reportData.map((sku, idx) => (
                <div
                  key={idx}
                  className="group bg-card p-4 rounded-[2rem] border-2 hover:border-primary transition-all relative overflow-hidden shadow-sm hover:shadow-xl"
                >
                  <div
                    className={cn(
                      "absolute top-0 right-0 px-4 py-1.5 rounded-bl-2xl text-[10px] font-black uppercase text-white z-10 shadow-sm",
                      sku.issue === "missing" ? "bg-red-500" : "bg-amber-500",
                    )}
                  >
                    {sku.issue}
                  </div>
                  <div className="aspect-[4/3] w-full bg-muted/50 rounded-2xl mb-4 overflow-hidden flex items-center justify-center border shadow-inner">
                    {sku.image ? (
                      <img
                        src={sku.image}
                        onClick={() => setZoomedImage(sku.image)}
                        className="h-full w-full object-contain p-3 cursor-zoom-in transition-transform duration-500 group-hover:scale-110"
                      />
                    ) : (
                      <ImageIcon className="w-10 h-10 opacity-10" />
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="font-mono font-black text-primary text-sm leading-none">
                      {sku.sku}
                    </p>
                    <p className="text-[11px] font-medium text-muted-foreground line-clamp-2 leading-tight h-8">
                      {sku.name}
                    </p>
                    <div className="pt-3 border-t-2 border-dashed flex justify-between items-center text-[10px] font-black text-muted-foreground/80 uppercase tracking-tight">
                      {/* Added a space between the number and 'Reports' */}
                      <span className="flex items-center gap-1">
                        <FileText className="w-3 h-3" /> {sku.occurrences} Reports
                      </span>

                      {/* Added 'Last Reported:' label */}
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Last Reported:{" "}
                        {sku.last_seen.split(" ")[0]}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Image Zoom Modal */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-xl flex items-center justify-center p-6 cursor-zoom-out animate-in fade-in duration-200"
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-[2.5rem] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={zoomedImage}
              className="w-full h-auto max-h-[80vh] object-contain p-8"
            />
            <button
              onClick={() => setZoomedImage(null)}
              className="absolute top-6 right-6 bg-black/5 hover:bg-red-500 hover:text-white p-3 rounded-full transition-all"
            >
              <XCircle className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default withAuth(EnquiryPage, [1, 2, 3, 4, 5, 7, 8, 9, 10]);
