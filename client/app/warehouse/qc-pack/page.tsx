"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { withAuth } from "@/components/auth/withAuth";
import { PackingService } from "@/middleware/services/warehouse/PackingService";
import {
  CheckCircle2,
  Search,
  X,
  ImageOff,
  ChevronRight,
  AlertCircle,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";

function PackPage() {
  const barcodeRef = useRef<HTMLInputElement>(null);
  const [order, setOrder] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);

  // QC Verification States
  const [checkedOrder, setCheckedOrder] = useState(false);
  const [checkedSkus, setCheckedSkus] = useState<string[]>([]);
  const [checkedQty, setCheckedQty] = useState(false);

  // Image issue states: 'none' | 'wrong' | 'missing'
  const [imageIssues, setImageIssues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!order) barcodeRef.current?.focus();
  }, [order]);

  const handleScan = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const barcode = barcodeRef.current?.value.trim();
    if (!barcode) return;

    setLoading(true);
    try {
      const data = await PackingService.getOrderDetails(barcode);
      setOrder(data);

      const initialIssues: Record<string, string> = {};
      data.items.forEach((item: any) => {
        initialIssues[item.sku] = !item.image_url ? "missing" : "none";
      });
      setImageIssues(initialIssues);
      toast.success(`Order ${data.order_no} Loaded`);
    } catch (err: any) {
      toast.error(err.message || "Order not found");
      resetOrder();
    } finally {
      setLoading(false);
      if (barcodeRef.current) barcodeRef.current.value = "";
    }
  };

  const resetOrder = () => {
    setOrder(null);
    setCheckedOrder(false);
    setCheckedSkus([]);
    setCheckedQty(false);
    setImageIssues({});
    setTimeout(() => barcodeRef.current?.focus(), 50);
  };

  const toggleSku = (sku: string) => {
    if (!checkedOrder) return toast.warning("Verify Order Number first!");
    setCheckedSkus((prev) =>
      prev.includes(sku) ? prev.filter((s) => s !== sku) : [...prev, sku],
    );
  };

  const toggleWrongImage = (e: React.MouseEvent, sku: string) => {
    e.stopPropagation();
    setImageIssues((prev) => ({
      ...prev,
      [sku]: prev[sku] === "wrong" ? "none" : "wrong",
    }));
  };

  const handleSubmit = async () => {
    if (!order?.barcode) return;
    setLoading(true);
    try {
      const data = await PackingService.submitPackedOrder({
        barcode: order.barcode,
        issues: imageIssues,
      });
      toast.success(data.message || "Order QC Successful!");
      resetOrder();
    } catch (err: any) {
      toast.error(err.message || "Submission failed");
    } finally {
      setLoading(false);
    }
  };

  const allSkusChecked = order?.items.every((item: any) =>
    checkedSkus.includes(item.sku),
  );
  const canSubmit = checkedOrder && allSkusChecked && checkedQty;

  return (
    <div className="min-h-screen bg-background p-4 pb-32">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl font-black tracking-tight text-primary">
            Packing Station
          </h1>
          <p className="text-muted-foreground font-medium">
            Verify items and report image discrepancies.
          </p>
        </header>

        {/* Scanner Section */}
        <div className="sticky top-4 z-50 bg-card/90 backdrop-blur-xl border-2 shadow-2xl p-3 rounded-2xl flex flex-wrap md:flex-nowrap items-center gap-4">
          <div className="relative flex-1 min-w-[280px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <input
              ref={barcodeRef}
              onKeyDown={handleScan}
              disabled={loading || !!order}
              placeholder={order ? "Order Active" : "Scan AWB Barcode..."}
              className="w-full pl-12 pr-4 py-4 bg-muted/50 border-none rounded-xl focus:ring-2 focus:ring-primary font-mono text-lg"
            />
          </div>

          {order && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCheckedOrder(!checkedOrder)}
                className={cn(
                  "flex items-center gap-3 px-6 py-4 rounded-xl border-2 transition-all font-mono font-bold",
                  checkedOrder
                    ? "bg-green-500/10 border-green-500 text-green-600"
                    : "bg-background border-border",
                )}
              >
                <CheckCircle2
                  className={cn(
                    "w-5 h-5",
                    checkedOrder ? "text-green-500" : "text-muted-foreground",
                  )}
                />
                #{order.order_no}
              </button>
              <button
                onClick={resetOrder}
                className="p-4 rounded-xl hover:bg-destructive/10 text-destructive border border-transparent hover:border-destructive/20"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          )}
        </div>

        {/* SKU Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {order?.items?.map((item: any, idx: number) => {
            const isChecked = checkedSkus.includes(item.sku);
            const currentIssue = imageIssues[item.sku];

            return (
              <div
                key={idx}
                onClick={() => toggleSku(item.sku)}
                className={cn(
                  "group relative flex flex-col bg-card border-2 transition-all duration-300 rounded-[2rem] overflow-hidden cursor-pointer",
                  isChecked
                    ? "border-green-500 ring-8 ring-green-500/5 shadow-lg"
                    : "border-border hover:border-primary/50",
                )}
              >
                {/* HEADER SECTION - Reorganized to avoid overlap */}
                <div className="p-6 pb-2 flex justify-between items-start gap-4">
                  <div className="space-y-1 overflow-hidden">
                    <h3 className="text-xl font-black tracking-tight truncate">
                      {item.sku}
                    </h3>
                    <p className="text-muted-foreground text-xs line-clamp-1">
                      {item.name}
                    </p>
                  </div>

                  {/* Verification Circle moved here */}
                  <div
                    className={cn(
                      "shrink-0 h-8 w-8 rounded-full border-2 flex items-center justify-center transition-all",
                      isChecked
                        ? "bg-green-500 border-green-500"
                        : "border-muted-foreground/30",
                    )}
                  >
                    {isChecked && (
                      <Check className="text-white w-5 h-5 stroke-[3px]" />
                    )}
                  </div>
                </div>

                {/* IMAGE ISSUE BADGES - Repositioned slightly lower or integrated */}
                <div className="px-6 flex gap-2">
                  <button
                    onClick={(e) => toggleWrongImage(e, item.sku)}
                    className={cn(
                      "z-20 px-3 py-1 rounded-full text-[10px] font-black uppercase transition-all shadow-sm border",
                      currentIssue === "none" &&
                        "bg-muted text-muted-foreground opacity-40 hover:opacity-100",
                      currentIssue === "missing" &&
                        "bg-red-600 text-white border-red-700",
                      currentIssue === "wrong" &&
                        "bg-amber-500 text-white border-amber-600",
                    )}
                  >
                    {currentIssue === "missing"
                      ? "⚠️ Missing"
                      : currentIssue === "wrong"
                        ? "❌ Wrong Image"
                        : "Report Issue"}
                  </button>
                </div>

                <div className="aspect-square bg-muted/30 m-6 rounded-3xl flex items-center justify-center overflow-hidden border-2 border-dashed border-border group-hover:bg-muted/50 transition-colors">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      className="w-full h-full object-contain p-6 transition-transform duration-700 group-hover:scale-110"
                      alt={item.sku}
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-muted-foreground/40 text-center px-4">
                      <ImageOff className="w-12 h-12 stroke-[1px]" />
                      <span className="text-[10px] uppercase font-black tracking-widest">
                        Image Unavailable
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Floating Bottom Panel */}
        {order && allSkusChecked && (
          <div className="fixed bottom-8 left-1/2 -translate-x-1/2 w-[95%] max-w-2xl z-50 animate-in fade-in slide-in-from-bottom-10">
            <div className="bg-card/80 backdrop-blur-2xl border-2 border-primary/20 p-3 rounded-[2.5rem] shadow-2xl flex flex-col gap-3">
              {/* Transporter and Barcode Information explicitly visible to the QC person */}
              <div className="bg-background/60 rounded-[1.8rem] px-6 py-4 flex flex-wrap justify-between items-center text-sm font-black uppercase tracking-widest text-primary border shadow-inner">
                <div className="flex gap-2 items-center">
                  <span className="text-muted-foreground text-[10px]">
                    Transporter:
                  </span>
                  <span className="bg-primary/10 px-4 py-1.5 rounded-xl border border-primary/20 text-lg sm:text-2xl tracking-tighter italic">
                    {order.transporter_name || "UNASSIGNED"}
                  </span>
                </div>
                <div className="flex gap-2 items-center mt-2 sm:mt-0">
                  <span className="text-muted-foreground text-[10px]">
                    Barcode:
                  </span>
                  <span className="bg-primary/10 px-3 py-1.5 rounded-lg border border-primary/20 font-mono tracking-normal text-xs sm:text-sm">
                    {order.barcode}
                  </span>
                </div>
              </div>

              {/* Action Buttons row */}
              <div className="flex flex-row items-center justify-between gap-4">
                <button
                  onClick={() => setCheckedQty(!checkedQty)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-3 py-5 rounded-[1.8rem] transition-all font-black text-xs uppercase tracking-widest",
                    checkedQty
                      ? "bg-green-600 text-white shadow-lg"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <CheckCircle2 className="w-5 h-5" />
                  Total QTY: {order.total_qty}
                </button>

                <button
                  onClick={handleSubmit}
                  disabled={!canSubmit || loading}
                  className={cn(
                    "flex-[1.5] py-5 rounded-[1.8rem] font-black uppercase tracking-[0.1em] transition-all transform active:scale-95 flex items-center justify-center gap-2 shadow-xl",
                    canSubmit
                      ? "bg-primary text-primary-foreground hover:opacity-90 shadow-primary/20"
                      : "bg-muted text-muted-foreground cursor-not-allowed opacity-50",
                  )}
                >
                  {loading ? "Submitting..." : "SUBMIT QC"}
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default withAuth(PackPage, [1, 2, 3, 4, 5, 7, 10]);
