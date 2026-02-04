import * as React from "react";
import { useMemo, useState } from "react";
import { differenceInDays, parseISO, format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { ChevronRight, ChevronDown, Box, ShoppingCart } from "lucide-react";
import { OrderSku } from "@/middleware/services/project-house/pendencyServices";

type BucketKey =
  | "< 5 days"
  | "5-10 days"
  | "11-20 days"
  | "21-45 days"
  | "> 45 days";

interface BucketData {
  label: BucketKey;
  orders: Record<string, OrderSku[]>;
  totalOrders: number;
  totalSkus: number;
  orderColor: string;
}

export function OrderSummary({ data }: { data: OrderSku[] }) {
  const summaryData = useMemo(() => {
    const buckets: Record<BucketKey, BucketData> = {
      "> 45 days": {
        label: "> 45 days",
        orders: {},
        totalOrders: 0,
        totalSkus: 0,
        orderColor: "text-red-600",
      },
      "21-45 days": {
        label: "21-45 days",
        orders: {},
        totalOrders: 0,
        totalSkus: 0,
        orderColor: "text-orange-600",
      },
      "11-20 days": {
        label: "11-20 days",
        orders: {},
        totalOrders: 0,
        totalSkus: 0,
        orderColor: "text-yellow-600",
      },
      "5-10 days": {
        label: "5-10 days",
        orders: {},
        totalOrders: 0,
        totalSkus: 0,
        orderColor: "text-blue-600",
      },
      "< 5 days": {
        label: "< 5 days",
        orders: {},
        totalOrders: 0,
        totalSkus: 0,
        orderColor: "text-green-600",
      },
    };

    const now = new Date();

    data.forEach((item) => {
      if (item.app_status === "Closed") return;

      const orderDate =
        typeof item.order_date === "string"
          ? parseISO(item.order_date)
          : item.order_date;
      const age = differenceInDays(now, orderDate);

      let key: BucketKey = "> 45 days";

      if (age < 5) key = "< 5 days";
      else if (age <= 10) key = "5-10 days";
      else if (age <= 20) key = "11-20 days";
      else if (age <= 45) key = "21-45 days";

      if (!buckets[key].orders[item.extern_order_no]) {
        buckets[key].orders[item.extern_order_no] = [];
        buckets[key].totalOrders += 1;
      }
      buckets[key].orders[item.extern_order_no].push(item);
      buckets[key].totalSkus += 1;
    });

    return Object.values(buckets);
  }, [data]);

  const [expandedBuckets, setExpandedBuckets] = useState<Record<string, boolean>>(
    {},
  );
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>({});

  const toggleBucket = (label: string) => {
    setExpandedBuckets((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const toggleOrder = (orderNo: string) => {
    setExpandedOrders((prev) => ({ ...prev, [orderNo]: !prev[orderNo] }));
  };

  return (
    <div className="w-full">
      <div className="rounded-md border relative max-h-[70vh] overflow-auto">
        <Table className="min-w-full">
          <TableHeader>
            <TableRow className="shadow-sm">
              <TableHead className="w-[50px] text-center sticky top-0 bg-background z-10" />
              <TableHead className="text-left sticky top-0 bg-background z-10">
                Group / Details
              </TableHead>
              <TableHead className="text-center sticky top-0 bg-background z-10">
                Orders / Order Qty
              </TableHead>
              <TableHead className="text-center sticky top-0 bg-background z-10">
                SKUs / Open Qty
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summaryData.map((bucket) => (
              <React.Fragment key={bucket.label}>
                {/* LEVEL 1: BUCKET */}
                <TableRow
                  className="cursor-pointer hover:bg-muted/50 font-medium"
                  onClick={() => toggleBucket(bucket.label)}
                >
                  <TableCell className="text-center">
                    {expandedBuckets[bucket.label] ? (
                      <ChevronDown className="h-4 w-4 mx-auto" />
                    ) : (
                      <ChevronRight className="h-4 w-4 mx-auto" />
                    )}
                  </TableCell>
                  <TableCell className={`text-left ${bucket.orderColor}`}>
                    {bucket.label}
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex items-center justify-center gap-2">
                      <ShoppingCart className="h-4 w-4 text-muted-foreground" />
                      {bucket.totalOrders}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex items-center justify-center gap-2">
                      <Box className="h-4 w-4 text-muted-foreground" />
                      {bucket.totalSkus}
                    </div>
                  </TableCell>
                </TableRow>

                {/* LEVEL 2: ORDERS */}
                {expandedBuckets[bucket.label] &&
                  Object.entries(bucket.orders).map(([orderNo, skus]) => {
                    const isExpanded = expandedOrders[orderNo];
                    const isPriority = skus.some((s) => s.priority_flag);

                    // Calculate totals
                    const orderTotalQty = skus.reduce(
                      (sum, item) => sum + (Number(item.total_qty) || 0),
                      0,
                    );
                    const orderOpenQty = skus.reduce(
                      (sum, item) => sum + (Number(item.open_qty) || 0),
                      0,
                    );

                    return (
                      <React.Fragment key={orderNo}>
                        <TableRow
                          className="cursor-pointer hover:bg-muted/50 border-b-0"
                          onClick={() => toggleOrder(orderNo)}
                        >
                          <TableCell className="text-center" />
                          <TableCell className="text-left">
                            <div className="flex items-center gap-2 pl-4">
                              {isExpanded ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                              <span className="font-medium">Order: {orderNo}</span>

                              {/* Priority Star (Only if priority exists) */}
                              {isPriority && (
                                <span
                                  className="text-yellow-500 text-lg leading-none ml-2"
                                  title="Priority Order"
                                >
                                  ★
                                </span>
                              )}
                            </div>
                          </TableCell>

                          {/* 🔹 COLUMN 3 LOGIC: If Expanded -> Show Total Qty | If Collapsed -> Show "X Items" */}
                          <TableCell
                            className={`text-center text-sm ${
                              isExpanded
                                ? "font-medium text-slate-700"
                                : "text-muted-foreground"
                            }`}
                          >
                            {isExpanded ? orderTotalQty : `${skus.length} Items`}
                          </TableCell>

                          {/* 🔹 COLUMN 4 LOGIC: If Expanded -> Show Open Qty | If Collapsed -> Show Empty */}
                          <TableCell className="text-center text-sm font-medium text-slate-700">
                            {isExpanded ? orderOpenQty : ""}
                          </TableCell>
                        </TableRow>

                        {/* LEVEL 3: SKUS */}
                        {isExpanded &&
                          skus.map((sku, index) => (
                            <TableRow
                              key={`${orderNo}-${sku.sku}-${index}`}
                              className="hover:bg-muted/50 border-b-0"
                            >
                              <TableCell />
                              <TableCell className="text-left py-2">
                                <div className="pl-12 flex items-center gap-2">
                                  <Box className="h-3 w-3 text-muted-foreground" />
                                  <HoverCard>
                                    <HoverCardTrigger asChild>
                                      <span className="text-sm font-medium cursor-pointer hover:underline underline-offset-2 decoration-slate-400">
                                        {sku.sku}
                                      </span>
                                    </HoverCardTrigger>
                                    <HoverCardContent className="w-68 text-center">
                                      {sku.image_url ? (
                                        <img
                                          src={sku.image_url}
                                          alt={sku.sku}
                                          className="h-60 w-60 object-cover rounded-md mx-auto"
                                          onError={(e) => {
                                            (e.target as HTMLImageElement).src =
                                              "https://placehold.co/160x160/27272a/71717a?text=No+Image";
                                          }}
                                        />
                                      ) : (
                                        <div className="flex items-center justify-center h-40 w-40 bg-muted rounded-md mx-auto">
                                          <p className="text-sm text-muted-foreground">
                                            No Image
                                          </p>
                                        </div>
                                      )}
                                      <p className="text-sm mt-2 font-medium">
                                        {sku.product_name || "—"}
                                      </p>
                                    </HoverCardContent>
                                  </HoverCard>
                                </div>
                              </TableCell>
                              <TableCell className="text-center py-2 text-sm text-muted-foreground">
                                {sku.total_qty || 0}
                              </TableCell>
                              <TableCell className="text-center py-2 text-sm text-muted-foreground">
                                {sku.open_qty || 0}
                              </TableCell>
                            </TableRow>
                          ))}
                      </React.Fragment>
                    );
                  })}
              </React.Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
