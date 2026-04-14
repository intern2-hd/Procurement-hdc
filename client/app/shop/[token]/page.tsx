"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams } from "next/navigation";
import { PurchaseListService } from "@/middleware";
import { toast } from "sonner";
import {
  Loader2,
  ShoppingBag,
  Plus,
  Search,
  ChevronRight,
  Store,
  Check,
  Info,
  ArrowLeft,
  Camera,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import Image from "next/image";
import { formatDateOnly } from "@/lib/utils";

export default function MobileShopPage() {
  const { token } = useParams();
  const [list, setList] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [vendors, setVendors] = useState<any[]>([]);
  const [uoms, setUoms] = useState<string[]>([]);

  // Shopping session state
  const [selectedItems, setSelectedItems] = useState<number[]>([]);
  const [isBuying, setIsBuying] = useState(false);
  const [isSubmitLoading, setIsSubmitLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Form State for current transaction
  const [transactionForm, setTransactionForm] = useState({
    vendor_id: null as number | null,
    is_provisional: false, // Default to Registered
    vendor_name: "",
    shop_name: "",
    phone_number: "",
    items: [] as any[],
  });

  const fetchData = async () => {
    try {
      const listData = await PurchaseListService.getShoppingList(token as string);
      setList(listData);
      const vendorData = await PurchaseListService.getVendors();
      setVendors(vendorData);
      const uomData = await PurchaseListService.getVendorUoms();
      setUoms(uomData);
    } catch (error: any) {
      toast.error(error.message || "Failed to load shopping list");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [token]);

  const filteredItems = useMemo(() => {
    if (!list?.items) return [];
    if (!searchQuery.trim()) return list.items;
    const query = searchQuery.toLowerCase();
    return list.items.filter(
      (item: any) =>
        (item.product_name || "").toLowerCase().includes(query) ||
        (item.sku || "").toLowerCase().includes(query),
    );
  }, [list?.items, searchQuery]);

  const toggleItemSelection = (itemId: number) => {
    setSelectedItems((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId],
    );
  };

  const startBuying = () => {
    if (selectedItems.length === 0) {
      toast.error("Please select at least one item");
      return;
    }

    // Initialize form items based on selection
    const initialItems = selectedItems.map((id) => {
      const listItem = list.items.find((i: any) => i.id === id);
      return {
        list_item_id: id,
        sku: listItem.sku,
        product_name: listItem.product_name,
        image_url: listItem.image_url,
        requested_qty: listItem.requested_qty,
        purchased_qty: listItem.purchased_qty || 0,
        uom: listItem.uom,
        qty: 0,
        rate: 0,
        vendor_uom: listItem.uom || "pcs",
        conversion_factor: 1,
        conversion_type: "ratio",
        total_converted_qty: 0,
      };
    });

    // Fully reset vendor form fields to avoid duplicate previous entries
    setTransactionForm({
      vendor_id: null,
      is_provisional: false,
      vendor_name: "",
      shop_name: "",
      phone_number: "",
      items: initialItems,
    });
    setIsBuying(true);
  };

  const handleTransactionSubmit = async () => {
    // Validation
    if (!transactionForm.vendor_name && !transactionForm.vendor_id) {
      toast.error("Please select or enter a vendor");
      return;
    }

    for (const item of transactionForm.items) {
      if (item.qty <= 0) {
        toast.error(`Please enter valid quantity for ${item.sku}`);
        return;
      }
    }

    setIsSubmitLoading(true);
    try {
      await PurchaseListService.recordTransaction(token as string, {
        vendor_id: transactionForm.vendor_id as any,
        is_provisional: transactionForm.is_provisional,
        vendor_name: transactionForm.vendor_name,
        shop_name: transactionForm.shop_name,
        phone_number: transactionForm.phone_number,
        items: transactionForm.items.map((i) => ({
          list_item_id: i.list_item_id,
          qty: i.qty,
          rate: i.rate,
          vendor_uom: i.vendor_uom,
          conversion_factor: i.conversion_factor || 1,
        })),
      });
      toast.success("Transaction recorded successfully!");
      setIsBuying(false);
      setSelectedItems([]);
      fetchData(); // Refresh list to see progress
    } catch (error: any) {
      toast.error(error.message || "Failed to save transaction");
    } finally {
      setIsSubmitLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-12 w-12 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 font-medium animate-pulse">
          Loading your shopping list...
        </p>
      </div>
    );
  }

  if (!list) return <div className="p-10 text-center">Invalid Link</div>;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-32 transition-colors">
      {/* Header */}
      <div className="bg-indigo-700 dark:bg-indigo-900 text-white p-5 pb-10 sticky top-0 z-10 shadow-lg rounded-b-[2.5rem]">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h1 className="text-2xl font-bold">{list.title || "Shopping List"}</h1>
            <p className="text-indigo-100 text-sm opacity-90">
              ID: #{list.id} • {list.department_name}
            </p>
            {list.deadline && (
              <p
                className={`text-xs mt-1 font-bold ${
                  new Date(list.deadline) < new Date() &&
                  list.status !== "COMPLETED"
                    ? "text-red-300"
                    : "text-indigo-100"
                }`}
              >
                Deadline: {formatDateOnly(list.deadline)}
              </p>
            )}
          </div>
          <Badge className="bg-white/20 hover:bg-white/30 text-white border-none backdrop-blur-md">
            {list.status}
          </Badge>
        </div>
        <div className="flex gap-2 text-xs">
          <span className="bg-white/10 px-2 py-1 rounded">{list.type_name}</span>
          <span className="bg-white/10 px-2 py-1 rounded">{list.reason_name}</span>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="px-4 -mt-5 relative z-20">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-md p-4 flex justify-around border dark:border-slate-800">
          <div className="text-center">
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-1">
              Total Items
            </p>
            <p className="text-lg font-bold text-slate-800 dark:text-slate-100">
              {list.items?.length || 0}
            </p>
          </div>
          <div className="w-px bg-slate-100 dark:bg-slate-800 h-8 self-center"></div>
          <div className="text-center">
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-1">
              Remaining
            </p>
            <p className="text-lg font-bold text-orange-500">
              {list.items?.filter((i: any) => i.purchased_qty < i.requested_qty)
                .length || 0}
            </p>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="px-4 mt-4">
        <div className="relative group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500 transition-colors group-focus-within:text-indigo-500" />
          <Input
            placeholder="Search by name or SKU..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-11 h-12 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 rounded-xl shadow-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm dark:text-slate-200"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-4 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-3 w-3 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* Item List */}
      <div className="p-4 space-y-4">
        {filteredItems.length === 0 && (
          <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-200">
            <div className="bg-slate-50 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3">
              <Search className="h-6 w-6 text-slate-300" />
            </div>
            <p className="text-slate-500 text-sm font-medium">
              No items found matching "{searchQuery}"
            </p>
            <button
              onClick={() => setSearchQuery("")}
              className="text-indigo-600 text-xs font-bold mt-2 uppercase tracking-wider"
            >
              Clear Search
            </button>
          </div>
        )}
        {filteredItems.map((item: any) => {
          const isComplete = item.purchased_qty >= item.requested_qty;
          const isSelected = selectedItems.includes(item.id);

          return (
            <div
              key={item.id}
              onClick={() => !isComplete && toggleItemSelection(item.id)}
              className={`relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border transition-all duration-300 transform ${
                isSelected
                  ? "border-indigo-500 ring-2 ring-indigo-200 dark:ring-indigo-900/40 scale-[1.02]"
                  : "border-slate-200 dark:border-slate-800 shadow-sm"
              }`}
            >
              {isComplete && (
                <div className="absolute top-2 right-2 z-10">
                  <div className="bg-green-500 text-white p-1 rounded-full">
                    <Check className="h-4 w-4" />
                  </div>
                </div>
              )}

              <div className="flex p-3 gap-4">
                {/* Product Image */}
                <div
                  className="relative h-24 w-24 rounded-xl bg-slate-100 dark:bg-slate-800/50 overflow-hidden flex-shrink-0 border dark:border-slate-800 cursor-pointer active:scale-95 transition-transform"
                  onClick={(e) => {
                    if (item.image_url) {
                      e.stopPropagation();
                      setSelectedImage(item.image_url);
                    }
                  }}
                >
                  {item.image_url ? (
                    <>
                      <img
                        src={item.image_url}
                        alt={item.product_name}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute top-1 right-1 bg-black/50 p-1 rounded-md">
                        <Search className="h-3 w-3 text-white" />
                      </div>
                    </>
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-slate-300 dark:text-slate-600">
                      <ShoppingBag className="h-8 w-8" />
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0 py-1">
                  <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate leading-tight mb-1">
                    {item.product_name}
                  </h3>
                  <p className="text-xs font-mono text-indigo-600 dark:text-indigo-400 mb-2 uppercase tracking-tighter">
                    {item.sku}
                  </p>

                  <div className="flex items-end justify-between mt-auto">
                    <div>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-tight">
                        Req.
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-200 leading-none">
                        {item.requested_qty}{" "}
                        <span className="text-[9px] font-normal text-slate-400 ml-1">
                          {item.uom}
                        </span>
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-tight">
                        Purchased
                      </p>
                      <p
                        className={`text-sm font-bold leading-none ${
                          isComplete ? "text-green-600" : "text-indigo-600/80"
                        }`}
                      >
                        {item.purchased_qty}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="h-1 bg-slate-100 dark:bg-slate-800 w-full">
                <div
                  className={`h-full transition-all duration-700 ease-in-out ${
                    isComplete ? "bg-green-500" : "bg-indigo-500"
                  }`}
                  style={{
                    width: `${Math.min(
                      (item.purchased_qty / item.requested_qty) * 100,
                      100,
                    )}%`,
                  }}
                />
              </div>

              {isSelected && (
                <div className="absolute inset-0 bg-indigo-600/5 pointer-events-none transition-opacity" />
              )}
            </div>
          );
        })}
      </div>

      {/* Floating Action Bar */}
      {selectedItems.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 p-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 shadow-[0_-10px_20px_rgba(0,0,0,0.05)] z-20 transition-all animate-in slide-in-from-bottom duration-300">
          <div className="max-w-md mx-auto flex items-center gap-4">
            <div className="flex-1">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium font-bold italic tracking-tighter">
                Buying {selectedItems.length} items
              </p>
              <div className="flex -space-x-2 overflow-hidden mt-1">
                {selectedItems.slice(0, 5).map((id) => {
                  const itm = list.items.find((i: any) => i.id === id);
                  return (
                    <div
                      key={id}
                      className="inline-block h-8 w-8 rounded-full ring-2 ring-white dark:ring-slate-900 bg-slate-200 dark:bg-slate-800 overflow-hidden border dark:border-slate-700 flex items-center justify-center"
                    >
                      {itm.image_url ? (
                        <img
                          src={itm.image_url}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ShoppingBag className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                      )}
                    </div>
                  );
                })}
                {selectedItems.length > 5 && (
                  <div className="inline-block h-8 w-8 rounded-full ring-2 ring-white dark:ring-slate-900 bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-[10px] font-bold text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800">
                    +{selectedItems.length - 5}
                  </div>
                )}
              </div>
            </div>
            <Button
              onClick={startBuying}
              className="bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-700 dark:hover:bg-indigo-800 h-12 px-6 rounded-xl font-bold shadow-lg shadow-indigo-200 dark:shadow-none"
            >
              Enter Shop Details <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* Transaction Modal */}
      <Dialog open={isBuying} onOpenChange={setIsBuying}>
        <DialogContent className="max-w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:max-w-3xl flex flex-col p-0 gap-0 border-none sm:rounded-3xl overflow-hidden shadow-2xl dark:bg-slate-900 transition-colors">
          <div className="bg-white dark:bg-slate-900 z-10 border-b dark:border-slate-800 p-4 flex items-center gap-4 shrink-0 transition-colors">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsBuying(false)}
              className="rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-5 w-5 dark:text-slate-300" />
            </Button>
            <div>
              <DialogTitle className="text-lg font-bold dark:text-slate-100">
                Shopping Receipt
              </DialogTitle>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">
                {transactionForm.items.length} Items Selected
              </p>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8 min-h-0 bg-white dark:bg-slate-950/20 transition-colors">
            {/* Vendor Type Selection */}
            <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
              <button
                onClick={() =>
                  setTransactionForm((prev) => ({
                    ...prev,
                    is_provisional: false,
                    vendor_id: null,
                    vendor_name: "",
                    shop_name: "",
                    phone_number: "",
                  }))
                }
                className={`flex-1 py-3 px-4 rounded-xl text-sm font-bold transition-all ${
                  !transactionForm.is_provisional
                    ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                }`}
              >
                Registered Vendor
              </button>
              <button
                onClick={() =>
                  setTransactionForm((prev) => ({
                    ...prev,
                    is_provisional: true,
                    vendor_id: null,
                    vendor_name: "",
                    shop_name: "",
                    phone_number: "",
                  }))
                }
                className={`flex-1 py-3 px-4 rounded-xl text-sm font-bold transition-all ${
                  transactionForm.is_provisional
                    ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                }`}
              >
                Unregistered Vendor
              </button>
            </div>

            {/* Vendor Details Section */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="h-8 w-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Store className="h-5 w-5" />
                </div>
                <h3 className="text-slate-800 dark:text-slate-100 font-bold">
                  {transactionForm.is_provisional
                    ? "Unregistered Vendor Details"
                    : "Select Registered Vendor"}
                </h3>
              </div>

              <div className="grid gap-4">
                {!transactionForm.is_provisional ? (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold uppercase text-slate-500">
                      Search Vendor
                    </Label>
                    <Combobox
                      options={vendors
                        .filter((v) => !v.is_provisional)
                        .map((v) => ({
                          label: `${v.name} (${v.shop_name})`,
                          value: String(v.id),
                        }))}
                      value={String(transactionForm.vendor_id || "")}
                      onChange={(val) => {
                        const v = vendors.find((vend) => String(vend.id) === val);
                        if (v) {
                          setTransactionForm((prev) => ({
                            ...prev,
                            vendor_id: v.id,
                            vendor_name: v.name || "",
                            shop_name: v.shop_name || "",
                            is_provisional: false,
                          }));
                        }
                      }}
                      placeholder="Select from registered list..."
                      className="rounded-xl h-12"
                    />
                  </div>
                ) : (
                  <div className="space-y-5 animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold uppercase text-slate-500">
                        Vendor / Person Name
                      </Label>
                      <div className="relative">
                        <Input
                          placeholder="Type or select existing..."
                          value={transactionForm.vendor_name || ""}
                          list="provisional-vendor-suggestions"
                          autoComplete="off"
                          onChange={(e) => {
                            const val = e.target.value;
                            const existing = vendors.find(
                              (v) => v.is_provisional && v.name === val,
                            );

                            setTransactionForm((prev) => {
                              const shouldClear =
                                val.trim() === "" ||
                                (prev.vendor_id !== null && !existing);

                              return {
                                ...prev,
                                vendor_name: val,
                                vendor_id: existing ? existing.id : null,
                                shop_name:
                                  existing && existing.shop_name
                                    ? existing.shop_name
                                    : shouldClear
                                      ? ""
                                      : prev.shop_name,
                                phone_number:
                                  existing && existing.phone_number
                                    ? existing.phone_number
                                    : shouldClear
                                      ? ""
                                      : prev.phone_number,
                              };
                            });
                          }}
                          className="rounded-xl h-12 border-slate-200 focus:ring-indigo-500 pr-10"
                        />
                        <datalist id="provisional-vendor-suggestions">
                          {vendors
                            .filter((v) => v.is_provisional)
                            .map((v) => (
                              <option key={v.id} value={v.name}>
                                {v.shop_name ? `(${v.shop_name})` : ""}
                              </option>
                            ))}
                        </datalist>
                        {transactionForm.vendor_id && (
                          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500">
                            <Check className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-bold uppercase text-slate-500">
                          Shop Name (Optional)
                        </Label>
                        <Input
                          placeholder="e.g. Jai Shri Fabrics"
                          value={transactionForm.shop_name || ""}
                          onChange={(e) =>
                            setTransactionForm((prev) => ({
                              ...prev,
                              shop_name: e.target.value,
                            }))
                          }
                          className="rounded-xl h-12 border-slate-200"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-bold uppercase text-slate-500">
                          WhatsApp / Phone (Optional)
                        </Label>
                        <Input
                          type="tel"
                          placeholder="10-digit number"
                          value={transactionForm.phone_number || ""}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, ""); // Keep only digits
                            if (val.length <= 10) {
                              setTransactionForm((prev) => ({
                                ...prev,
                                phone_number: val,
                              }));
                            }
                          }}
                          className="rounded-xl h-12 border-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Items Entry Section */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="h-8 w-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <h3 className="text-slate-800 dark:text-slate-100 font-bold">
                  Purchased Items
                </h3>
              </div>

              <div className="space-y-6">
                {transactionForm.items.map((item, idx) => (
                  <div
                    key={item.list_item_id}
                    className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-4"
                  >
                    <div className="flex gap-3">
                      {/* Small Image */}
                      <div
                        className="h-16 w-16 rounded-xl bg-white dark:bg-slate-800 border dark:border-slate-700 overflow-hidden flex-shrink-0 cursor-pointer active:scale-95 transition-transform"
                        onClick={() =>
                          item.image_url && setSelectedImage(item.image_url)
                        }
                      >
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-slate-300 dark:text-slate-600">
                            <ShoppingBag className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="font-bold text-slate-800 dark:text-slate-100 text-sm leading-tight">
                              {item.product_name}
                            </p>
                            <p className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 uppercase mt-0.5">
                              {item.sku}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">
                              Balance
                            </p>
                            <p className="text-sm font-bold text-orange-600">
                              {Math.max(
                                0,
                                item.requested_qty - (item.purchased_qty || 0),
                              )}{" "}
                              <span className="text-[10px] font-normal text-slate-500 uppercase">
                                {item.uom}
                              </span>
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">
                          Buying Qty
                        </Label>
                        <Input
                          type="number"
                          placeholder="0"
                          value={item.qty || ""}
                          onChange={(e) => {
                            const newItems = [...transactionForm.items];
                            const newQty = Number(e.target.value);
                            newItems[idx].qty = newQty;

                            // Re-calculate based on type
                            if (newItems[idx].conversion_type === "total") {
                              const total = newItems[idx].total_converted_qty || 0;
                              newItems[idx].conversion_factor =
                                newQty > 0
                                  ? parseFloat((total / newQty).toFixed(4))
                                  : 0;
                            } else {
                              newItems[idx].total_converted_qty = parseFloat(
                                (
                                  newQty * (newItems[idx].conversion_factor || 1)
                                ).toFixed(2),
                              );
                            }

                            setTransactionForm((prev) => ({
                              ...prev,
                              items: newItems,
                            }));
                          }}
                          className="bg-white dark:bg-slate-900 border-none shadow-sm rounded-xl h-11 dark:text-slate-200"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">
                          Amount (₹)
                        </Label>
                        <Input
                          type="number"
                          placeholder="0"
                          value={item.rate || ""}
                          onChange={(e) => {
                            const newItems = [...transactionForm.items];
                            newItems[idx].rate = Number(e.target.value);
                            setTransactionForm((prev) => ({
                              ...prev,
                              items: newItems,
                            }));
                          }}
                          className="bg-white dark:bg-slate-900 border-none shadow-sm rounded-xl h-11 dark:text-slate-200"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">
                          Vnd. UOM
                        </Label>
                        <Input
                          placeholder="Initials"
                          value={item.vendor_uom || ""}
                          list="uom-suggestions"
                          onChange={(e) => {
                            const newItems = [...transactionForm.items];
                            newItems[idx].vendor_uom = e.target.value;
                            setTransactionForm((prev) => ({
                              ...prev,
                              items: newItems,
                            }));
                          }}
                          className="bg-white dark:bg-slate-900 border-none shadow-sm rounded-xl h-11 dark:text-slate-200"
                        />
                      </div>
                      <div className="col-span-2 md:col-span-1 lg:col-span-2 space-y-2 lg:mt-0">
                        <div className="flex items-center justify-between">
                          <Label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">
                            Conversion
                          </Label>
                          <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg scale-90 origin-right">
                            <button
                              onClick={() => {
                                const newItems = [...transactionForm.items];
                                newItems[idx].conversion_type = "ratio";
                                setTransactionForm({
                                  ...transactionForm,
                                  items: newItems,
                                });
                              }}
                              className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${
                                item.conversion_type === "ratio"
                                  ? "bg-white dark:bg-slate-700 text-indigo-600 shadow-sm"
                                  : "text-slate-400"
                              }`}
                            >
                              RATIO
                            </button>
                            <button
                              onClick={() => {
                                const newItems = [...transactionForm.items];
                                newItems[idx].conversion_type = "total";
                                setTransactionForm({
                                  ...transactionForm,
                                  items: newItems,
                                });
                              }}
                              className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${
                                item.conversion_type === "total"
                                  ? "bg-white dark:bg-slate-700 text-indigo-600 shadow-sm"
                                  : "text-slate-400"
                              }`}
                            >
                              TOTAL
                            </button>
                          </div>
                        </div>

                        {item.conversion_type === "ratio" ? (
                          <div className="space-y-1 animate-in fade-in slide-in-from-top-1 duration-200">
                            <Input
                              type="number"
                              placeholder="Ratio"
                              value={item.conversion_factor || ""}
                              onChange={(e) => {
                                const newItems = [...transactionForm.items];
                                const val = Number(e.target.value);
                                newItems[idx].conversion_factor = val;
                                newItems[idx].total_converted_qty = parseFloat(
                                  (Number(item.qty || 0) * val).toFixed(2),
                                );
                                setTransactionForm((prev) => ({
                                  ...prev,
                                  items: newItems,
                                }));
                              }}
                              className="bg-indigo-50/50 dark:bg-indigo-900/10 border-indigo-100 dark:border-indigo-800 shadow-sm rounded-xl h-11 dark:text-slate-200"
                            />
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 italic px-1">
                              1 {item.vendor_uom || "Unit"} ={" "}
                              {item.conversion_factor || 1} {item.uom}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-1 animate-in fade-in slide-in-from-top-1 duration-200">
                            <Input
                              type="number"
                              placeholder={`Total ${item.uom}`}
                              value={item.total_converted_qty || ""}
                              onChange={(e) => {
                                const newItems = [...transactionForm.items];
                                const total = Number(e.target.value);
                                newItems[idx].total_converted_qty = total;
                                const qty = Number(item.qty || 0);
                                newItems[idx].conversion_factor =
                                  qty > 0
                                    ? parseFloat((total / qty).toFixed(4))
                                    : 0;
                                setTransactionForm((prev) => ({
                                  ...prev,
                                  items: newItems,
                                }));
                              }}
                              className="bg-indigo-50/50 dark:bg-indigo-900/10 border-indigo-100 dark:border-indigo-800 shadow-sm rounded-xl h-11 dark:text-slate-200"
                            />
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 italic px-1">
                              Total converted qty of {item.qty}{" "}
                              {item.vendor_uom || "units"} in {item.uom}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <datalist id="uom-suggestions">
                  {uoms.map((uom) => (
                    <option key={uom} value={uom} />
                  ))}
                </datalist>
              </div>
            </section>
          </div>

          <div className="bg-white dark:bg-slate-900 border-t dark:border-slate-800 p-4 z-20 transition-colors">
            <Button
              onClick={handleTransactionSubmit}
              disabled={isSubmitLoading}
              className="w-full h-14 rounded-2xl bg-indigo-600 hover:bg-indigo-700 font-bold text-lg shadow-xl shadow-indigo-100 dark:shadow-none"
            >
              {isSubmitLoading ? (
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
              ) : (
                "Save Receipt & Continue"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Image Preview Dialog */}
      <Dialog
        open={!!selectedImage}
        onOpenChange={(open) => !open && setSelectedImage(null)}
      >
        <DialogContent className="max-w-[95vw] p-0 overflow-hidden bg-transparent border-none shadow-none focus:outline-none">
          <DialogHeader className="sr-only">
            <DialogTitle>Image Preview</DialogTitle>
          </DialogHeader>
          {selectedImage && (
            <div className="relative w-full h-full flex items-center justify-center p-4">
              <img
                src={selectedImage}
                alt="Product Preview"
                className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
              />
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-6 right-6 bg-black/20 text-white rounded-full hover:bg-black/40"
                onClick={() => setSelectedImage(null)}
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
