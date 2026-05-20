"use client";

import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Loader2,
  QrCode,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  MousePointer2,
} from "lucide-react";
import { PackingService } from "@/middleware/services/warehouse/PackingService";
import { cn } from "@/lib/utils";
import { set } from "date-fns";

interface PickViewProps {
  picklistId: string;
}

export default function PickView({ picklistId }: PickViewProps) {
  const [items, setItems] = useState<any[]>([]);
  const [picklistNo, setPicklistNo] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeItemId, setActiveItemId] = useState<number | null>(null);
  const [scanValue, setScanValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadData();
  }, [picklistId]);

  const loadData = async () => {
    try {
      const data = await PackingService.getPicklistDetails(picklistId);
      setItems(data.items);
      setPicklistNo(data.info.picklist_no);
    } catch (err) {
      toast.error("Failed to load picklist items");
    } finally {
      setLoading(false);
    }
  };

  // Handle Barcode Scan for the ACTIVE card
  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = scanValue.trim();
    if (!barcode || !activeItemId) return;

    const item = items.find((i) => i.id === activeItemId);

    if (item && (item.sku === barcode || item.barcode === barcode)) {
      try {
        await PackingService.updatePickProgress(item.id, 1);
        setItems((prev) =>
          prev.map((i) =>
            i.id === item.id ? { ...i, picked_qty: i.picked_qty + 1 } : i,
          ),
        );
        toast.success(`Picked: ${item.sku}`);

        // If item is now finished, reset active state
        if (item.picked_qty + 1 >= item.total_qty) {
          setActiveItemId(null);
        }
      } catch (err) {
        toast.error("Update failed");
      }
    } else {
      toast.error("Barcode does not match selected item", {
        className: "bg-red-500 text-white",
      });
    }
    setScanValue("");
  };

  // Report Missing Label and Pick Item
  const handleNoLabel = async (e: React.MouseEvent, itemId: number) => {
    e.stopPropagation(); // Don't trigger card activation
    try {
      await PackingService.reportLabelIssue(itemId);
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId ? { ...i, picked_qty: i.picked_qty + 1 } : i,
        ),
      );
      toast.warning("Item picked & flagged for missing label");
    } catch (err) {
      toast.error("Reporting failed");
    }
  };

  if (loading)
    return (
      <div className="flex justify-center p-20">
        <Loader2 className="animate-spin" />
      </div>
    );

  const pendingItems = items.filter((i) => i.picked_qty < i.total_qty);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between bg-card p-4 rounded-2xl border border-muted/50 shadow-sm">
        <h2 className="text-xl font-bold text-primary">
          Picking List - {picklistNo}
        </h2>
        <p className="text-sm font-medium bg-primary/10 text-primary px-4 py-1 rounded-full">
          {pendingItems.length} SKUs Remaining
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {pendingItems.map((item) => {
          const isActive = activeItemId === item.id;

          return (
            <div
              key={item.id}
              onClick={() => {
                setActiveItemId(item.id);
                setTimeout(() => inputRef.current?.focus(), 50);
              }}
              className={cn(
                "group relative bg-card border rounded-[2.5rem] overflow-hidden transition-all duration-300 cursor-pointer shadow-sm",
                isActive
                  ? "ring-4 ring-primary border-transparent scale-[1.02] shadow-2xl"
                  : "hover:border-primary/30",
              )}
            >
              {/* Image Section */}
              <div className="aspect-square bg-muted relative">
                {item.image ? (
                  <img
                    src={item.image}
                    className="object-cover w-full h-full"
                    alt={item.sku}
                  />
                ) : (
                  <div className="flex items-center justify-center h-full">
                    <ImageIcon className="w-12 h-12 text-muted-foreground/20" />
                  </div>
                )}

                {isActive && (
                  <div className="absolute inset-0 bg-primary/20 backdrop-blur-[2px] flex items-center justify-center animate-in fade-in">
                    <div className="bg-background/90 p-4 rounded-2xl shadow-xl flex flex-col items-center gap-2">
                      <QrCode className="w-8 h-8 text-primary animate-pulse" />
                      <span className="text-xs font-black uppercase tracking-tighter">
                        Ready to Scan
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Content Section */}
              <div className="p-6 space-y-4">
                <div className="flex justify-between items-start gap-2">
                  {/* Added flex-1 and min-w-0 to make truncation responsive to the screen size */}
                  <div className="space-y-1 flex-1 min-w-0">
                    <h3
                      className={cn(
                        "font-bold leading-tight transition-all duration-300",
                        isActive
                          ? "text-base whitespace-normal break-words" // Wraps to show full name when tapped
                          : "text-lg truncate", // Keeps original 1-line truncation when inactive
                      )}
                    >
                      {item.name}
                    </h3>
                    <p className="text-primary font-mono font-black text-sm truncate">
                      {item.sku}
                    </p>
                  </div>

                  {/* Added shrink-0 to prevent the Bin column from getting squished */}
                  <div className="text-right shrink-0 ml-2">
                    <p className="text-[10px] uppercase font-bold text-muted-foreground">
                      Bin
                    </p>
                    <p className="font-black text-sm">{item.bin || "N/A"}</p>
                  </div>
                </div>

                <div className="flex items-end justify-between">
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground">
                      Progress
                    </p>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black">{item.picked_qty}</span>
                      <span className="text-muted-foreground font-bold">
                        / {item.total_qty}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={(e) => handleNoLabel(e, item.id)}
                    className="p-3 rounded-2xl bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white transition-all shadow-sm active:scale-90"
                    title="No Barcode Available"
                  >
                    <AlertCircle className="w-5 h-5" />
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="h-3 bg-muted rounded-full overflow-hidden border border-muted-foreground/5">
                  <div
                    className="h-full bg-primary transition-all duration-700 rounded-full"
                    style={{
                      width: `${(item.picked_qty / item.total_qty) * 100}%`,
                    }}
                  />
                </div>

                {/* Hidden Input for active card */}
                {isActive && (
                  <form
                    onSubmit={handleScan}
                    className="absolute inset-0 opacity-0 pointer-events-none"
                  >
                    <input
                      ref={inputRef}
                      value={scanValue}
                      onChange={(e) => setScanValue(e.target.value)}
                      onBlur={() => setActiveItemId(null)} // Deactivate if user clicks away
                      autoFocus
                    />
                  </form>
                )}
              </div>
            </div>
          );
        })}

        {pendingItems.length === 0 && (
          <div className="col-span-full py-20 text-center space-y-4 animate-in zoom-in duration-500">
            <div className="bg-green-500/10 w-24 h-24 rounded-full flex items-center justify-center mx-auto border-2 border-green-500/20">
              <CheckCircle2 className="w-12 h-12 text-green-500" />
            </div>
            <h2 className="text-3xl font-black italic uppercase tracking-tighter">
              Picking Complete
            </h2>
            <p className="text-muted-foreground font-medium">
              Head back to dashboard to finalize this picklist.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
