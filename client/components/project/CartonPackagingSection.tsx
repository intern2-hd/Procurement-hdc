"use client";

import { useEffect, useRef, useState } from "react";
import {
  CartonPackagingService,
  type CartonChannel,
  type CartonItem,
  type Carton,
} from "@/middleware/services/project-house/CartonPackagingService";
import { toast } from "sonner";
import { Package, Printer, Plus, Loader2, ScanLine, Trash2, Check, X } from "lucide-react";
import tokenService from "@/middleware/services/TokenService";
import useStore from "@/stores/authStore";

// ─── Channel display config ────────────────────────────────────────────────────

const CHANNEL_CONFIG: Record<
  string,
  { label: string; color: string; accent: string; scanPlaceholder: string }
> = {
  blinkit: {
    label: "Blinkit",
    color: "emerald",
    accent: "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400",
    scanPlaceholder: "Scan Barcode / Item Code / SKU...",
  },
  hamleys: {
    label: "Hamleys",
    color: "red",
    accent: "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400",
    scanPlaceholder: "Scan EAN / Article No / Barcode...",
  },
  "hamleys-stores": {
    label: "Hamleys",
    color: "red",
    accent: "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400",
    scanPlaceholder: "Scan EAN / Article No / Barcode...",
  },
  "amazon-fba": {
    label: "Amazon FBA",
    color: "orange",
    accent: "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400",
    scanPlaceholder: "Scan FNSKU / ASIN / Barcode...",
  },
  swiggy: {
    label: "Swiggy",
    color: "orange",
    accent: "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400",
    scanPlaceholder: "Scan Barcode / SKU...",
  },
  offline: {
    label: "Offline",
    color: "blue",
    accent: "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400",
    scanPlaceholder: "Scan Barcode / SKU...",
  },
  generic: {
    label: "Generic",
    color: "blue",
    accent: "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400",
    scanPlaceholder: "Scan Barcode / SKU...",
  },
};

function getConfig(channel: string) {
  return CHANNEL_CONFIG[channel.toLowerCase()] ?? CHANNEL_CONFIG["generic"];
}

// ─── Print barcode type per channel ───────────────────────────────────────────

const CHANNEL_BARCODE_TYPE: Record<string, string> = {
  blinkit: "blinkit_master_carton",
  hamleys: "master_carton",
  "hamleys-stores": "master_carton",
  "amazon-fba": "amazon_master_carton",
  swiggy: "swiggyflabel",
  offline: "master_carton",
  generic: "master_carton",
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface CartonPackagingSectionProps {
  ticketId: number;
  /** The channel determines which PO source items are fetched from. */
  channel: CartonChannel;
  /** Optional title override; defaults to "Carton Packaging — <Channel>". */
  title?: string;
  /** The ticket's own SKU list (used as fallback for ticket_sku_id resolution). */
  allSkus?: any[];
  /** The project name of the ticket. */
  projectName?: string;
  /** Optional passed Blinkit items / PO items from parent */
  blinkitItems?: any[];
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CartonPackagingSection({
  ticketId,
  channel,
  title,
  allSkus = [],
  projectName,
  blinkitItems,
}: CartonPackagingSectionProps) {
  const [loading, setLoading] = useState(true);
  const [cartons, setCartons] = useState<Carton[]>([]);
  const [poItems, setPoItems] = useState<CartonItem[]>([]);
  /** Key: poItem.id → units per carton draft qty */
  const [packingQty, setPackingQty] = useState<Record<number, number>>({});
  /** Key: poItem.id → number of cartons multiplier (default 1) */
  const [packingMultiplier, setPackingMultiplier] = useState<Record<number, number>>({});
  const [isCreating, setIsCreating] = useState(false);
  const [isPrinting, setIsPrinting] = useState<Record<number, boolean>>({});

  const user = useStore((state) => state.user);
  const isSuperUser = user?.role === 7 || user?.id === 20 || user?.id === 23;
  const [isPrintingAll, setIsPrintingAll] = useState(false);
  const [scanInput, setScanInput] = useState("");
  const [swiggyVinculum, setSwiggyVinculum] = useState<any>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const cfg = getConfig(channel);
  const channelNorm = channel.toLowerCase() as CartonChannel;

  const [isMultiSku, setIsMultiSku] = useState(
    ["hamleys", "hamleys-stores", "broadway"].includes(channelNorm)
  );

  // ─── Data loading ────────────────────────────────────────────────────────

  const loadData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const promises: any[] = [
        CartonPackagingService.getCartons(ticketId),
        CartonPackagingService.getItems(ticketId, channelNorm).catch(() => ({
          items: [],
          channel: channelNorm,
        })),
      ];

      const results = await Promise.all(promises);
      const cartonsRes = results[0];
      const itemsRes = results[1];

      setCartons((cartonsRes as any).data ?? []);
      setPoItems((itemsRes as any).items ?? []);

      // Vinculum invoice comes embedded in the items response for Swiggy channel
      if (channelNorm === "swiggy") {
        setSwiggyVinculum((itemsRes as any).vinculum_invoice || null);
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to load carton data");
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useEffect(() => {
    if (ticketId) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId, channel]);

  // ─── Derived: packed qty map (ticket_sku_id → total packed qty) ──────────

  const packedQtyMap: Record<number, number> = {};
  cartons.forEach((c) => {
    c.items.forEach((i) => {
      packedQtyMap[i.ticket_sku_id] = (packedQtyMap[i.ticket_sku_id] || 0) + i.qty;
    });
  });

  // ─── Scan handler ────────────────────────────────────────────────────────

  const handleScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !scanInput.trim()) return;
    const scanned = scanInput.trim().toLowerCase();

    const item = poItems.find(
      (i) =>
        (i.sku_name || "").toLowerCase() === scanned ||
        (i.item_code || "").toLowerCase() === scanned ||
        (i.barcode || "").toLowerCase() === scanned
    );

    if (item) {
      // Use ticket_sku_id for packed-qty lookup; fall back to item.id
      const tSkuId = item.ticket_sku_id ?? item.id;
      const alreadyPacked = packedQtyMap[tSkuId] || 0;
      const currentQty = packingQty[item.id] || 0;
      const currentMult = packingMultiplier[item.id] || 1;
      const currentDraftTotal = currentQty * currentMult;
      const remaining = (item.qty || 0) - (alreadyPacked + currentDraftTotal);

      if (remaining > 0) {
        setPackingQty((prev) => ({ ...prev, [item.id]: currentQty + 1 }));
        setPackingMultiplier((prev) => ({ ...prev, [item.id]: prev[item.id] || 1 }));
        toast.success(`Scanned: +1 ${item.sku_name || item.item_code}`);
      } else {
        toast.error(
          `Cannot pack more of ${item.sku_name || item.item_code} — all units already packed`
        );
      }
    } else {
      toast.error(`"${scanInput}" not found in this order`);
    }

    setScanInput("");
  };

  // ─── Pack / generate carton ──────────────────────────────────────────────

  const handlePack = async () => {
    setIsCreating(true);
    try {
      const activeItems = poItems
        .filter((item) => (packingQty[item.id] || 0) > 0)
        .map((item) => {
          const qtyPerCarton = packingQty[item.id] || 0;
          const multiplier = Math.max(1, packingMultiplier[item.id] || 1);
          const tSkuId = item.ticket_sku_id ?? null;
          const alreadyPacked = packedQtyMap[item.ticket_sku_id ?? item.id] || 0;
          const remainingBeforeDraft = (item.qty || 0) - alreadyPacked;
          return {
            item,
            ticket_sku_id: tSkuId,
            sku_id: item.sku_id ?? null,
            qtyPerCarton,
            multiplier,
            totalUnits: qtyPerCarton * multiplier,
            remainingBeforeDraft,
          };
        });

      if (activeItems.length === 0) {
        toast.error("Please add quantities to pack");
        setIsCreating(false);
        return;
      }

      // Validation
      for (const it of activeItems) {
        if (it.totalUnits > it.remainingBeforeDraft) {
          toast.error(
            `Total units for ${it.item.sku_name || it.item.item_code} (${it.totalUnits}) exceeds remaining PO quantity (${it.remainingBeforeDraft})`
          );
          setIsCreating(false);
          return;
        }
      }

      if (!isMultiSku) {
        // Generate separate cartons for each SKU based on multiplier
        let totalGenerated = 0;
        for (const it of activeItems) {
          for (let i = 0; i < it.multiplier; i++) {
            await CartonPackagingService.createCarton(
              ticketId,
              [{ ticket_sku_id: it.ticket_sku_id, sku_id: it.sku_id, qty: it.qtyPerCarton }],
              channelNorm
            );
            totalGenerated++;
          }
        }
        toast.success(`${totalGenerated} carton${totalGenerated > 1 ? "s" : ""} generated successfully`);
      } else {
        // Multi-SKU bundling
        const maxMultiplier = Math.max(...activeItems.map((it) => it.multiplier));
        let totalGenerated = 0;
        for (let m = 0; m < maxMultiplier; m++) {
          const cartonItems = activeItems
            .filter((it) => m < it.multiplier)
            .map((it) => ({
              ticket_sku_id: it.ticket_sku_id,
              sku_id: it.sku_id,
              qty: it.qtyPerCarton,
            }));
          if (cartonItems.length > 0) {
            await CartonPackagingService.createCarton(ticketId, cartonItems, channelNorm);
            totalGenerated++;
          }
        }
        toast.success(`${totalGenerated} carton${totalGenerated > 1 ? "s" : ""} generated successfully`);
      }

      setPackingQty({});
      setPackingMultiplier({});
      await loadData(false);
    } catch (err: any) {
      toast.error(err.body?.message || err.message || "Failed to create carton");
    } finally {
      setIsCreating(false);
      // Re-focus scan input after generation
      setTimeout(() => scanRef.current?.focus(), 100);
    }
  };

  // ─── Helpers to resolve Blinkit item details (MRP & Item Code) ───────────

  const getItemMrp = (item?: any) => {
    if (!item) return "";
    if (channelNorm === "blinkit") {
      const sourceList = (blinkitItems && blinkitItems.length > 0) ? blinkitItems : poItems;
      const matched = sourceList.find(
        (p: any) =>
          (item.ticket_sku_id && p.ticket_sku_id && p.ticket_sku_id === item.ticket_sku_id) ||
          (item.sku_id && p.sku_id && p.sku_id === item.sku_id) ||
          (item.item_code && p.item_code && String(p.item_code).trim().toLowerCase() === String(item.item_code).trim().toLowerCase()) ||
          (item.sku_name && p.sku_name && String(p.sku_name).trim().toLowerCase() === String(item.sku_name).trim().toLowerCase()) ||
          (item.barcode && p.barcode && String(p.barcode).trim().toLowerCase() === String(item.barcode).trim().toLowerCase())
      );
      if (matched && matched.mrp !== undefined && matched.mrp !== null && matched.mrp !== "") {
        return matched.mrp;
      }
    }
    return item.mrp || "";
  };

  const getItemCode = (item?: any) => {
    if (!item) return "";
    if (channelNorm === "blinkit") {
      const sourceList = (blinkitItems && blinkitItems.length > 0) ? blinkitItems : poItems;
      const matched = sourceList.find(
        (p: any) =>
          (item.ticket_sku_id && p.ticket_sku_id && p.ticket_sku_id === item.ticket_sku_id) ||
          (item.sku_id && p.sku_id && p.sku_id === item.sku_id) ||
          (item.item_code && p.item_code && String(p.item_code).trim().toLowerCase() === String(item.item_code).trim().toLowerCase()) ||
          (item.sku_name && p.sku_name && String(p.sku_name).trim().toLowerCase() === String(item.sku_name).trim().toLowerCase()) ||
          (item.barcode && p.barcode && String(p.barcode).trim().toLowerCase() === String(item.barcode).trim().toLowerCase())
      );
      if (matched && matched.item_code) {
        return matched.item_code;
      }
    }
    return channelNorm === "swiggy"
      ? (item?.swiggy_item_code || item?.item_code || "")
      : (item?.item_code || "");
  };

  // ─── Print label ─────────────────────────────────────────────────────────

  const handlePrint = async (carton: Carton) => {
    if (channelNorm === "swiggy") {
      const hasPoRef = swiggyVinculum?.po_number || swiggyVinculum?.external_order_no;
      const hasInvoice = swiggyVinculum?.invoice_no;
      if (!hasPoRef || !hasInvoice) {
        toast.error("Please upload the Vinculum Invoice first (PO / Invoice No missing)");
        return;
      }
    }
    setIsPrinting((prev) => ({ ...prev, [carton.id]: true }));
    try {
      const barcodeType = isMultiSku ? "multi_sku_master_carton" : (CHANNEL_BARCODE_TYPE[channelNorm] ?? "master_carton");
      const firstItem = carton.items[0];

      const priceVal = getItemMrp(firstItem);
      const itemCodeVal = getItemCode(firstItem);

      const payload = {
        sku: [firstItem?.sku_name || "MIXED"],
        quantity: [firstItem?.qty || 1],
        barcode: [firstItem?.barcode || carton.barcode],
        barcodetype: [barcodeType],
        productName: [firstItem?.product_name || "Carton"],
        price: [priceVal],
        category: [carton.barcode],
        swiggy_item_code: [itemCodeVal],
        po_number: [swiggyVinculum?.po_number || swiggyVinculum?.external_order_no || ""],
        invoice_number: [swiggyVinculum?.invoice_no || ""],
        multi_sku_items: isMultiSku ? [JSON.stringify(carton.items.map((i) => ({ sku: i.sku_name || "SKU", qty: i.qty })))] : [],
        project_name: [projectName || ""]
      };

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL || ""}/product/barcode/print`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenService.token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      if (!response.ok) throw new Error("Print failed");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${carton.barcode}_label.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error("Failed to print label");
    } finally {
      setIsPrinting((prev) => ({ ...prev, [carton.id]: false }));
    }
  };

  const handlePrintAll = async () => {
    if (cartons.length === 0) return;
    if (channelNorm === "swiggy") {
      const hasPoRef = swiggyVinculum?.po_number || swiggyVinculum?.external_order_no;
      const hasInvoice = swiggyVinculum?.invoice_no;
      if (!hasPoRef || !hasInvoice) {
        toast.error("Please upload the Vinculum Invoice first (PO / Invoice No missing)");
        return;
      }
    }
    setIsPrintingAll(true);
    try {
      const barcodeType = isMultiSku ? "multi_sku_master_carton" : (CHANNEL_BARCODE_TYPE[channelNorm] ?? "master_carton");

      const payload = {
        sku: cartons.map(c => c.items[0]?.sku_name || "MIXED"),
        quantity: cartons.map(c => c.items[0]?.qty || 1),
        barcode: cartons.map(c => c.items[0]?.barcode || c.barcode),
        barcodetype: cartons.map(() => barcodeType),
        productName: cartons.map(c => c.items[0]?.product_name || "Carton"),
        price: cartons.map(c => getItemMrp(c.items[0])),
        category: cartons.map(c => c.barcode),
        swiggy_item_code: cartons.map(c => getItemCode(c.items[0])),
        po_number: cartons.map(() => swiggyVinculum?.po_number || swiggyVinculum?.external_order_no || ""),
        invoice_number: cartons.map(() => swiggyVinculum?.invoice_no || ""),
        multi_sku_items: cartons.map(c => isMultiSku ? JSON.stringify(c.items.map((i) => ({ sku: i.sku_name || "SKU", qty: i.qty }))) : ""),
        project_name: cartons.map(() => projectName || "")
      };

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL || ""}/product/barcode/print`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenService.token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      if (!response.ok) throw new Error("Print failed");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `All_Cartons_${ticketId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error("Failed to print all labels");
    } finally {
      setIsPrintingAll(false);
    }
  };

  // ─── Delete carton ───────────────────────────────────────────────────────

  const handleDelete = async (cartonId: number) => {
    try {
      await CartonPackagingService.deleteCarton(cartonId);
      toast.success("Carton deleted");
      await loadData(false);
    } catch (err: any) {
      toast.error(err.body?.message || err.message || "Failed to delete carton");
    } finally {
      setConfirmDeleteId(null);
    }
  };

  // ─── Loading state ───────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="p-5 flex justify-center">
        <Loader2 className="animate-spin text-emerald-600" />
      </div>
    );
  }

  const sectionTitle = title ?? `Carton Packaging — ${cfg.label}`;
  const totalCartons = cartons.length;
  const scannedCartons = cartons.filter((c) => c.is_scanned).length;

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl mt-6 p-5 shadow-sm">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 mb-5 border-b border-gray-100 dark:border-gray-800 pb-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${cfg.accent}`}>
            <Package size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">{sectionTitle}</h2>
            {totalCartons > 0 && (
              <p className="text-xs text-gray-500 mt-0.5">
                {scannedCartons}/{totalCartons} cartons scanned
              </p>
            )}
            <div className="mt-2 flex items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-gray-400 font-medium">Multiple SKU single carton?</span>
              <button
                onClick={() => setIsMultiSku(!isMultiSku)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  isMultiSku ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-700'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                    isMultiSku ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
              <span className="text-sm font-bold text-gray-900 dark:text-white">
                {isMultiSku ? 'Yes' : 'No'}
              </span>
            </div>
          </div>
        </div>

        {/* Progress badge */}
        {totalCartons > 0 && (
          <div className="flex items-center gap-2">
            <span
              className={`text-xs px-3 py-1 rounded-full font-bold ${
                scannedCartons === totalCartons
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {scannedCartons === totalCartons ? "✓ All Scanned" : `${totalCartons - scannedCartons} Pending`}
            </span>
          </div>
        )}
      </div>

      {/* ── Pack New Carton Form ── */}
      <div className="mb-8">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-sm font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
            Pack New Carton
          </h3>

          {/* Scan input */}
          <div className="relative">
            <ScanLine
              size={16}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              ref={scanRef}
              type="text"
              placeholder={cfg.scanPlaceholder}
              className="pl-8 pr-3 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 w-72"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={handleScan}
              autoFocus
            />
          </div>
        </div>

        {/* PO items table */}
        {poItems.length === 0 ? (
          <div className="text-center py-10 bg-gray-50 dark:bg-gray-800/30 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
            <Package size={32} className="mx-auto mb-2 text-gray-300" />
            <p className="text-gray-500 text-sm font-medium">
              No items found for {cfg.label}.
              {channelNorm !== "offline" &&
                " Please upload the PO file first."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-lg">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">SKU / Item</th>
                  <th className="px-4 py-3 font-semibold text-center">PO Qty</th>
                  <th className="px-4 py-3 font-semibold text-center">Packed</th>
                  <th className="px-4 py-3 font-semibold text-center">Remaining</th>
                  <th className="px-4 py-3 font-semibold text-right min-w-[220px]">Pack Qty (Units × Cartons)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {poItems.map((item) => {
                  const tSkuId = item.ticket_sku_id ?? item.id;
                  const qtyPerBox = packingQty[item.id] || 0;
                  const multiplier = packingMultiplier[item.id] ?? (qtyPerBox > 0 ? 1 : 0);
                  const currentDraft = qtyPerBox * (multiplier || (qtyPerBox > 0 ? 1 : 0));
                  const alreadyPacked = packedQtyMap[tSkuId] || 0;
                  const totalPackedWithDraft = alreadyPacked + currentDraft;
                  const remaining = (item.qty || 0) - totalPackedWithDraft;
                  const isComplete = (item.qty || 0) - alreadyPacked <= 0;

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isComplete
                          ? "bg-emerald-50/50 dark:bg-emerald-900/10"
                          : "hover:bg-gray-50 dark:hover:bg-gray-800/30"
                      }`}
                    >
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">
                        <div className="flex flex-col">
                          <span>{item.sku_name}</span>
                          {item.item_code && (
                            <span className="text-xs text-gray-400 font-mono">
                              {item.item_code}
                            </span>
                          )}
                          {item.barcode && (
                            <span className="text-xs text-gray-400 font-mono">
                              {item.barcode}
                            </span>
                          )}
                          {item.mrp != null && (item.mrp as any) !== "" && (
                            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                              MRP: ₹{item.mrp}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center font-medium">{item.qty}</td>
                      <td
                        className={`px-4 py-3 text-center font-medium ${
                          isComplete ? "text-emerald-600" : "text-emerald-600"
                        }`}
                      >
                        {alreadyPacked}
                      </td>
                      <td
                        className={`px-4 py-3 text-center font-medium ${
                          isComplete ? "text-emerald-500" : "text-amber-600"
                        }`}
                      >
                        {isComplete ? "✓ Done" : remaining}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end gap-1">
                          <div className="flex items-center gap-1.5 justify-end">
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                placeholder="Qty"
                                title={isSuperUser ? "Units per carton" : "Direct entry restricted to authorized users. Please scan barcode."}
                                className={`w-20 px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-700 rounded-lg text-right bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold ${
                                  !isSuperUser ? "cursor-not-allowed bg-gray-50 dark:bg-gray-900 opacity-80" : ""
                                }`}
                                value={packingQty[item.id] || ""}
                                readOnly={!isSuperUser}
                                onChange={(e) => {
                                  if (!isSuperUser) return;
                                  const val = parseInt(e.target.value) || 0;
                                  setPackingQty((prev) => ({
                                    ...prev,
                                    [item.id]: val,
                                  }));
                                  if (val > 0 && !packingMultiplier[item.id]) {
                                    setPackingMultiplier((prev) => ({
                                      ...prev,
                                      [item.id]: 1,
                                    }));
                                  }
                                }}
                                disabled={isComplete}
                              />
                              <span className="absolute -top-2 left-2 px-1 bg-white dark:bg-gray-800 text-[9px] font-bold text-gray-400 pointer-events-none">
                                Qty
                              </span>
                            </div>
                            <span className="text-gray-400 font-bold text-xs">×</span>
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                placeholder="Boxes"
                                title={isSuperUser ? "Number of cartons multiplier" : "Direct entry restricted to authorized users. Please scan barcode."}
                                className={`w-20 px-2 py-1.5 text-xs border border-gray-300 dark:border-gray-700 rounded-lg text-right bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold ${
                                  !isSuperUser ? "cursor-not-allowed bg-gray-50 dark:bg-gray-900 opacity-80" : ""
                                }`}
                                value={packingMultiplier[item.id] || ""}
                                readOnly={!isSuperUser}
                                onChange={(e) => {
                                  if (!isSuperUser) return;
                                  const val = parseInt(e.target.value) || 0;
                                  setPackingMultiplier((prev) => ({
                                    ...prev,
                                    [item.id]: val,
                                  }));
                                }}
                                disabled={isComplete}
                              />
                              <span className="absolute -top-2 left-2 px-1 bg-white dark:bg-gray-800 text-[9px] font-bold text-gray-400 pointer-events-none">
                                Boxes
                              </span>
                            </div>
                          </div>
                          {currentDraft > 0 && (
                            <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                              = {currentDraft} units ({multiplier || 1} carton{(multiplier || 1) > 1 ? "s" : ""})
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end mt-4">
          <button
            onClick={handlePack}
            disabled={isCreating || Object.values(packingQty).every((v) => !v)}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isCreating ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
            Generate Carton
          </button>
        </div>
      </div>

      {/* ── Generated Cartons List ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
            Generated Cartons ({totalCartons})
          </h3>
          {cartons.length > 0 && (
            <button
              onClick={handlePrintAll}
              disabled={isPrintingAll}
              className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white px-4 py-1.5 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
            >
              {isPrintingAll ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Printer size={16} />
              )}
              Print All
            </button>
          )}
        </div>

        {cartons.length === 0 ? (
          <div className="text-center py-8 bg-gray-50 dark:bg-gray-800/30 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
            <p className="text-gray-500 font-medium text-sm">No cartons generated yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cartons.map((carton) => (
              <div
                key={carton.id}
                className={`border rounded-xl p-4 bg-white dark:bg-gray-800 shadow-sm relative overflow-hidden group transition-colors ${
                  carton.is_scanned
                    ? "border-emerald-300 dark:border-emerald-700"
                    : "border-gray-200 dark:border-gray-700 hover:border-emerald-400"
                }`}
              >
                {/* Scan badge */}
                <div className="absolute top-0 right-0 p-2">
                  <span
                    className={`text-[10px] px-2 py-1 rounded font-bold uppercase ${
                      carton.is_scanned
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {carton.is_scanned ? "✓ Scanned" : "Pending Scan"}
                  </span>
                </div>

                {/* Barcode */}
                <div className="mb-3 mt-1">
                  <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-0.5">
                    Barcode
                  </p>
                  <p className="font-mono text-sm font-black text-gray-900 dark:text-white tracking-wide">
                    {carton.barcode}
                  </p>
                  {carton.scanned_at && (
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      Scanned:{" "}
                      {new Date(carton.scanned_at).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                </div>

                {/* Items */}
                <div className="space-y-1 mb-4">
                  {carton.items.map((i) => {
                    const displayMrp = getItemMrp(i);
                    return (
                      <div key={i.id} className="flex justify-between items-center text-sm">
                        <div className="flex flex-col">
                          <span className="text-gray-600 dark:text-gray-400 line-clamp-1 mr-2">
                            {i.sku_name || "SKU"}
                          </span>
                          {displayMrp ? (
                            <span className="text-[11px] text-gray-400 font-medium">
                              MRP: ₹{displayMrp}
                            </span>
                          ) : null}
                        </div>
                        <span className="font-bold text-gray-900 dark:text-white">
                          × {i.qty}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  <button
                    onClick={() => handlePrint(carton)}
                    disabled={isPrinting[carton.id]}
                    className="flex-1 flex items-center justify-center gap-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white py-2 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
                  >
                    {isPrinting[carton.id] ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Printer size={14} />
                    )}
                    Print
                  </button>
                  {confirmDeleteId === carton.id ? (
                    <div className="flex gap-1">
                      <button
                        onClick={() => handleDelete(carton.id)}
                        className="p-2 rounded-lg text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
                        title="Confirm delete"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        title="Cancel delete"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteId(carton.id)}
                      className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                      title="Delete carton"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
