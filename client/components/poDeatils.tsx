"use client";
import { useEffect, useState } from "react";
import { RemarksForm } from "../components/RemarksForm";
import { RemarksList } from "../components/remarksList";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";

export function PODetail({ po }: { po: Opr }) {
  const [remarks, setRemarks] = useState<PurchaseOrderRemark[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch remarks when component mounts
  useEffect(() => {
    async function fetchRemarks() {
      try {
        const res = await OpenPurchaseOrderService.getRemarks(po.order_number, po.item_name);
        setRemarks(res);
      } catch (err) {
        console.error("Failed to load remarks", err);
      } finally {
        setLoading(false);
      }
    }

    fetchRemarks();
  }, [po.order_number, po.item_name]);

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-semibold">
        {po.order_number} - {po.item_name}
      </h2>

      {/* List existing remarks */}
      {loading ? (
        <p className="text-gray-500">Loading remarks...</p>
      ) : (
        <RemarksList remarks={remarks} />
      )}

      {/* Add new remarks */}
      <RemarksForm
        order_number={po.order_number}
        item_name={po.item_name}
        onAdded={(r) => setRemarks((prev) => [...prev, r])}
      />
    </div>
  );
}
