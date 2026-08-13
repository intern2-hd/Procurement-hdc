"use client";

import { useEffect, useState } from "react";
import { BlinkitServices } from "@/middleware/services/project-house/BlinkitServices";
import { toast } from "sonner";
import { Package, Printer, Plus, Loader2 } from "lucide-react";
import tokenService from "@/middleware/services/TokenService";

export default function CartonPackagingSection({ ticketId, allSkus = [] }: { ticketId: number, allSkus?: any[] }) {
  const [loading, setLoading] = useState(true);
  const [cartons, setCartons] = useState<any[]>([]);
  const [blinkitItems, setBlinkitItems] = useState<any[]>([]);
  const [packingData, setPackingData] = useState<{ [key: number]: number }>({});
  const [isCreating, setIsCreating] = useState(false);
  const [isPrinting, setIsPrinting] = useState<{ [key: number]: boolean }>({});
  const [scanInput, setScanInput] = useState("");

  const loadData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const [cartonsRes, fileRes] = await Promise.all([
        BlinkitServices.getCartons(ticketId),
        BlinkitServices.getBlinkitFile(ticketId.toString()).catch(() => ({ data: { items: [] } }))
      ]);
      setCartons(cartonsRes.data || (cartonsRes as any).items || []);
      const fetchedItems = (fileRes as any).items || (fileRes as any).data?.items || [];
      setBlinkitItems(fetchedItems);
    } catch (err) {
      console.error(err);
      toast.error("Failed to load carton data");
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useEffect(() => {
    if (ticketId) {
      loadData();
    }
  }, [ticketId]);

  const handlePack = async () => {
    setIsCreating(true);
    try {
      const itemsToPack = Object.entries(packingData)
        .filter(([_, qty]) => qty > 0)
        .map(([itemIdStr, qty]) => {
          const itemId = parseInt(itemIdStr);
          const bItem = blinkitItems.find(i => i.id === itemId);
          const ticketSku = allSkus.find(ts => ts.sku_id === bItem?.sku_id);
          return { 
            ticket_sku_id: ticketSku ? ticketSku.id : null, 
            sku_id: bItem?.sku_id,
            qty 
          };
        });

      if (itemsToPack.length === 0) {
        toast.error("Please add quantities to pack");
        setIsCreating(false);
        return;
      }

      await BlinkitServices.createCarton(ticketId, itemsToPack);
      toast.success("Carton created successfully");
      setPackingData({});
      await loadData(false);
    } catch (err: any) {
      toast.error(err.message || err.body?.message || "Failed to create carton");
    } finally {
      setIsCreating(false);
    }
  };

  const handlePrint = async (carton: any) => {
    setIsPrinting(prev => ({ ...prev, [carton.id]: true }));
    try {
      // The API expects arrays for sku, qty, barcode, etc.
      // We will print one label per carton, summarizing its contents or just a general label.
      // Usually, one carton = one SKU for Blinkit final label. If multiple, we might need a custom layout.
      // Let's assume the first item represents the box (or just print the carton details).
      const firstItem = carton.items[0];

      const payload = {
        sku: [firstItem?.sku_name || "MIXED"],
        quantity: [firstItem?.qty || 1],
        barcode: [firstItem?.barcode || carton.barcode],
        barcodetype: ["blinkit_master_carton"],
        productName: [firstItem?.product_name || "Carton"],
        price: [firstItem?.mrp || ""],
        category: [carton.barcode],
        swiggy_item_code: [firstItem?.item_code || ""],
      };

      const response = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL || ""}/product/barcode/print`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenService.token}`
        },
        body: JSON.stringify(payload)
      });
      console.log("response...",response)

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
    } catch (err) {
      toast.error("Failed to print label");
    } finally {
      setIsPrinting(prev => ({ ...prev, [carton.id]: false }));
    }
  };

  if (loading) {
    return <div className="p-5 flex justify-center"><Loader2 className="animate-spin text-emerald-600" /></div>;
  }

  // Calculate packed quantities
  const packedQtyMap: { [key: number]: number } = {};
  cartons.forEach(c => {
    c.items.forEach((i: any) => {
      packedQtyMap[i.ticket_sku_id] = (packedQtyMap[i.ticket_sku_id] || 0) + i.qty;
    });
  });



  const handleScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && scanInput.trim() !== "") {
      const scanned = scanInput.trim().toLowerCase();
      
      const item = blinkitItems.find(i => 
        (i.sku_name || "").toLowerCase() === scanned || 
        (i.item_code || "").toLowerCase() === scanned || 
        (i.barcode || "").toLowerCase() === scanned
      );

      if (item) {
        const ticketSku = allSkus.find(ts => ts.sku_id === item.sku_id);
        const tSkuId = ticketSku ? ticketSku.id : item.id;
        const packed = packedQtyMap[tSkuId] || 0;
        const currentPack = packingData[item.id] || 0;
        const remaining = (item.qty || 0) - (packed + currentPack);
        
        if (remaining > 0) {
          setPackingData(prev => ({ ...prev, [item.id]: currentPack + 1 }));
          toast.success(`Scanned: +1 ${item.sku_name || item.item_code}`);
        } else {
          toast.error(`Cannot pack more of ${item.sku_name || item.item_code} than remaining`);
        }
      } else {
        toast.error(`Item ${scanInput} not found in this PO`);
      }
      
      setScanInput("");
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl mt-6 p-5 shadow-sm">
      <div className="flex items-center gap-3 mb-5 border-b border-gray-100 dark:border-gray-800 pb-4">
        <div className="bg-emerald-100 dark:bg-emerald-900/30 p-2 rounded-lg">
          <Package className="text-emerald-600 dark:text-emerald-400" size={20} />
        </div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">Carton Packaging (Blinkit)</h2>
      </div>

      {/* Packaging Form */}
      <div className="mb-8">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-sm font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">Pack New Carton</h3>
          <input
            type="text"
            placeholder="Scan Barcode / SKU here..."
            className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 w-64"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            onKeyDown={handleScan}
            autoFocus
          />
        </div>
        <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-lg">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 dark:bg-gray-800/50 text-gray-700 dark:text-gray-300">
              <tr>
                <th className="px-4 py-3 font-semibold">SKU / Item Code</th>
                <th className="px-4 py-3 font-semibold text-center">PO Qty</th>
                <th className="px-4 py-3 font-semibold text-center">Packed</th>
                <th className="px-4 py-3 font-semibold text-center">Remaining</th>
                <th className="px-4 py-3 font-semibold text-right">Pack Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {blinkitItems.map(item => {
                const ticketSku = allSkus.find(ts => ts.sku_id === item.sku_id);
                const tSkuId = ticketSku ? ticketSku.id : item.id;
                const currentPack = packingData[item.id] || 0;
                const packed = (packedQtyMap[tSkuId] || 0) + currentPack;
                const remaining = (item.qty || 0) - packed;
                return (
                  <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">
                      {item.sku_name || item.item_code}
                    </td>
                    <td className="px-4 py-3 text-center">{item.qty}</td>
                    <td className="px-4 py-3 text-center text-emerald-600 font-medium">{packed}</td>
                    <td className="px-4 py-3 text-center text-amber-600 font-medium">{remaining}</td>
                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        min="0"
                        max={remaining}
                        className="w-20 px-2 py-1 border border-gray-300 dark:border-gray-700 rounded-lg text-right bg-white dark:bg-gray-800"
                        value={packingData[item.id] || ""}
                        onChange={(e) => setPackingData(prev => ({ ...prev, [item.id]: parseInt(e.target.value) || 0 }))}
                        disabled={remaining <= 0}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end mt-4">
          <button
            onClick={handlePack}
            disabled={isCreating}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all disabled:opacity-50"
          >
            {isCreating ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
            Generate Carton
          </button>
        </div>
      </div>

      {/* Generated Cartons List */}
      <div>
        <h3 className="text-sm font-bold text-gray-600 dark:text-gray-400 mb-3 uppercase tracking-wider">Generated Cartons</h3>
        {cartons.length === 0 ? (
          <div className="text-center py-8 bg-gray-50 dark:bg-gray-800/30 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
            <p className="text-gray-500 font-medium">No cartons generated yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cartons.map(carton => (
              <div key={carton.id} className="border border-gray-200 dark:border-gray-700 rounded-xl p-4 bg-white dark:bg-gray-800 shadow-sm relative overflow-hidden group hover:border-emerald-500 transition-colors">
                <div className="absolute top-0 right-0 p-2">
                  <span className={`text-[10px] px-2 py-1 rounded font-bold uppercase ${carton.is_scanned ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {carton.is_scanned ? 'Scanned' : 'Pending Scan'}
                  </span>
                </div>
                <div className="mb-3">
                  <p className="text-xs text-gray-500 font-bold mb-1">BARCODE</p>
                  <p className="font-mono text-sm font-black text-gray-900 dark:text-white">{carton.barcode}</p>
                </div>
                <div className="space-y-1 mb-4">
                  {carton.items.map((i: any) => (
                    <div key={i.id} className="flex justify-between text-sm">
                      <span className="text-gray-600 dark:text-gray-400 line-clamp-1 mr-2">{i.sku_name || 'SKU'}</span>
                      <span className="font-bold text-gray-900 dark:text-white">{i.qty}</span>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => handlePrint(carton)}
                  disabled={isPrinting[carton.id]}
                  className="w-full flex items-center justify-center gap-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white py-2 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
                >
                  {isPrinting[carton.id] ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />}
                  Print Label
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
