"use client";

import { useEffect, useState } from "react";
import GateEntryList from "@/components/gate-entry-list";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

import { Skeleton } from "@/components/ui/skeleton";

export default function GateEntryPage() {
  const [entries, setEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [page, setPage] = useState(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState(1);

  // 🔄 Fetch gate entries
  const loadGateEntries = async () => {
    try {
      setIsLoading(true);

      // ⬅ FIX: pass pagination parameters
      const data = await GateEntryPointService.getAllGateEntries(page, limit);
      console.log("Gate Entries Data:", data);

      setEntries(data.entries || []);
      setTotalPages(data.total_pages || 1);

    } catch (err) {
      console.error("Failed to load gate entries:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Run on mount + whenever page changes
  useEffect(() => {
    loadGateEntries();
  }, [page]);

  return (
    <GateEntryList
      entries={entries}
      isLoading={isLoading}
      page={page}
      totalPages={totalPages}
      setPage={setPage}
      reload={loadGateEntries}
    />
  );
}
