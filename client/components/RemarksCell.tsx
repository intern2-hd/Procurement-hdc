// components/RemarksCell.tsx
"use client";
import { useEffect, useState } from "react";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

function truncateWords(text: string, wordLimit: number) {
  const words = text.split(" ");
  if (words.length <= wordLimit) return text;
  return words.slice(0, wordLimit).join(" ") + " ...";
}

export function RemarksCell({
  order_number,
  item_name,
}: {
  order_number: string;
  item_name: string;
}) {
  const [remarks, setRemarks] = useState<PurchaseOrderRemark[] | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await OpenPurchaseOrderService.getRemarks(order_number, item_name);
        setRemarks(data);
      } catch (err) {
        console.error("Failed to load remarks", err);
        setRemarks([]);
      }
    };
    load();
  }, [order_number, item_name]);

  if (!remarks) return <span>Loading...</span>;
  if (remarks.length === 0) return <span>No remarks</span>;

  const lastTwo = remarks.slice(-2);

  return (
    <div className="flex flex-col gap-1 text-sm">
      {lastTwo.map((r, idx) => (
        <TooltipProvider key={idx}>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="truncate cursor-pointer">
                <span className="font-medium">{new Date(r.created_at).toLocaleDateString()}</span>
                {": "}
                {truncateWords(r.remark, 20)}
              </div>
            </TooltipTrigger>
            <TooltipContent className="max-w-md whitespace-pre-line">
              <p className="text-xs text-gray-300">
                {new Date(r.created_at).toLocaleString()}
              </p>
              <p>{r.remark}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ))}
    </div>
  );
}
