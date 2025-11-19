"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import GateEntryBifurcation from "@/components/gate_process_Bifurcation";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProcessPage() {
  const { id } = useParams();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchGateEntry = async () => {
    try {
      setLoading(true);
      const res = await GateEntryPointService.getGateEntryById(Number(id));
      const json = await res;
      setData(json.gate_entry);
    } catch (err) {
      console.error("Error fetching entry:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGateEntry();
  }, [id]);

  // 🟦 Skeleton Loader UI
  if (loading)
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-56" /> {/* Title */}

        <div className="space-y-4">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-5/6" />
          <Skeleton className="h-6 w-4/6" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-3/4" />
        </div>

        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    );

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Procurement Process</h1>

      <GateEntryBifurcation entry={data} reload={fetchGateEntry} />
    </div>
  );
}
