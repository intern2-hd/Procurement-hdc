import React, { useState, useMemo, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Trash2, Plus, PackagePlus, Loader2 } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { OptimizedCombobox } from "@/components/ui/optimized-combobox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { OrderSku } from "@/middleware/services/project-house/pendencyServices";
import { Product } from "@/middleware";

interface OrderEntry {
  id: string; // unique key for React
  externOrderNo: string;
  orderDate: Date | undefined;
  items: { sku: string; order_qty: number }[];
}

interface AddPlaceholderOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allSkus: Product[];
  onSuccess: (createdItems: OrderSku[]) => void;
}

function createEmptyOrder(): OrderEntry {
  return {
    id: crypto.randomUUID(),
    externOrderNo: "",
    orderDate: new Date(),
    items: [{ sku: "", order_qty: 1 }],
  };
}

export function AddPlaceholderOrderDialog({
  open,
  onOpenChange,
  allSkus,
  onSuccess,
}: AddPlaceholderOrderDialogProps) {
  const [orders, setOrders] = useState<OrderEntry[]>([createEmptyOrder()]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const skuOptions = useMemo(() => {
    return allSkus.map((p) => ({
      label: p.sku || "",
      value: p.sku || "",
    }));
  }, [allSkus]);

  // --- Order-level handlers ---
  const handleAddOrder = useCallback(() => {
    setOrders((prev) => [...prev, createEmptyOrder()]);
  }, []);

  const handleRemoveOrder = useCallback((orderId: string) => {
    setOrders((prev) => {
      const filtered = prev.filter((o) => o.id !== orderId);
      return filtered.length ? filtered : [createEmptyOrder()];
    });
  }, []);

  const handleOrderFieldChange = useCallback(
    (orderId: string, field: "externOrderNo" | "orderDate", value: any) => {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, [field]: value } : o)),
      );
    },
    [],
  );

  // --- Item-level handlers ---
  const handleAddItem = useCallback((orderId: string) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? { ...o, items: [...o.items, { sku: "", order_qty: 1 }] }
          : o,
      ),
    );
  }, []);

  const handleRemoveItem = useCallback((orderId: string, itemIndex: number) => {
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const newItems = o.items.filter((_, i) => i !== itemIndex);
        return {
          ...o,
          items: newItems.length ? newItems : [{ sku: "", order_qty: 1 }],
        };
      }),
    );
  }, []);

  const handleItemChange = useCallback(
    (orderId: string, itemIndex: number, field: string, value: any) => {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const newItems = [...o.items];
          (newItems[itemIndex] as any)[field] = value;
          return { ...o, items: newItems };
        }),
      );
    },
    [],
  );

  // --- Validation & Submit ---
  const handleSubmit = async () => {
    // Validate all orders
    for (let oi = 0; oi < orders.length; oi++) {
      const order = orders[oi];
      if (!order.externOrderNo.trim()) {
        toast.error(`Order ${oi + 1}: Please enter an Order Number`);
        return;
      }
      if (!order.orderDate) {
        toast.error(`Order ${oi + 1}: Please select an Order Date`);
        return;
      }
      for (let si = 0; si < order.items.length; si++) {
        if (!order.items[si].sku) {
          toast.error(`Order ${oi + 1}, Item ${si + 1}: Please select a SKU`);
          return;
        }
        if (order.items[si].order_qty <= 0) {
          toast.error(`Order ${oi + 1}, Item ${si + 1}: Quantity must be > 0`);
          return;
        }
      }
    }

    setIsSubmitting(true);
    try {
      const payload = orders.map((o) => ({
        extern_order_no: o.externOrderNo.toUpperCase(),
        order_date: o.orderDate!.toISOString(),
        skus: o.items,
      }));

      const res = await OrderSkuService.uploadPlaceholder(payload);

      toast.success(res.message || `${orders.length} order(s) added successfully`);

      // Reset form
      setOrders([createEmptyOrder()]);
      onOpenChange(false);

      // Pass created items to parent for optimistic UI update
      if (res.created_items) {
        onSuccess(res.created_items);
      }
    } catch (error: any) {
      const msg =
        error.body?.data?.message ||
        error.body?.message ||
        error.message ||
        "Failed to add order(s)";
      toast.error(msg);
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalItems = orders.reduce((sum, o) => sum + o.items.length, 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (isSubmitting) return; // Prevent close while submitting
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5" />
            Add Placeholder Orders
            <span className="text-sm font-normal text-muted-foreground ml-2">
              ({orders.length} order{orders.length > 1 ? "s" : ""}, {totalItems}{" "}
              item{totalItems > 1 ? "s" : ""})
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 pr-4 overflow-y-auto overflow-x-hidden min-h-0">
          <div className="space-y-4 py-2 min-h-[350px] pb-25">
            {orders.map((order, orderIndex) => (
              <div
                key={order.id}
                className="border rounded-lg p-4 bg-muted/20 space-y-3 relative"
                style={{ zIndex: 100 - orderIndex }}
              >
                {/* Order Header */}
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-muted-foreground">
                    Order {orderIndex + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive h-7 w-7"
                    onClick={() => handleRemoveOrder(order.id)}
                    disabled={isSubmitting}
                    title="Remove this order"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>

                {/* Order No + Date */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Order Number</Label>
                    <Input
                      placeholder="e.g. HD0001"
                      value={order.externOrderNo}
                      onChange={(e) =>
                        handleOrderFieldChange(
                          order.id,
                          "externOrderNo",
                          e.target.value.toUpperCase(),
                        )
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-1 flex flex-col">
                    <Label className="text-xs">Order Date</Label>
                    <DatePicker
                      value={order.orderDate}
                      onChange={(d) =>
                        handleOrderFieldChange(order.id, "orderDate", d)
                      }
                      placeholder="Select date"
                    />
                  </div>
                </div>

                {/* SKU Items */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label className="text-xs">SKUs</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => handleAddItem(order.id)}
                      disabled={isSubmitting}
                    >
                      <Plus className="w-3 h-3 mr-1" /> Add SKU
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {order.items.map((item, itemIndex) => (
                      <div
                        key={itemIndex}
                        className="flex items-center gap-2 p-2 bg-background rounded-md relative"
                        style={{ zIndex: 50 - itemIndex }}
                      >
                        <div className="flex-1 relative">
                          <OptimizedCombobox
                            options={skuOptions}
                            value={item.sku}
                            onChange={(val) =>
                              handleItemChange(order.id, itemIndex, "sku", val)
                            }
                            placeholder="Search SKU..."
                          />
                        </div>
                        <div className="w-20">
                          <Input
                            type="number"
                            min="1"
                            value={item.order_qty}
                            onChange={(e) =>
                              handleItemChange(
                                order.id,
                                itemIndex,
                                "order_qty",
                                parseInt(e.target.value) || 0,
                              )
                            }
                            disabled={isSubmitting}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive h-8 w-8 shrink-0"
                          onClick={() => handleRemoveItem(order.id, itemIndex)}
                          disabled={isSubmitting}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="flex-row justify-between sm:justify-between border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddOrder}
            disabled={isSubmitting}
          >
            <Plus className="w-4 h-4 mr-2" /> Add Another Order
          </Button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                `Save ${orders.length} Order${orders.length > 1 ? "s" : ""}`
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
