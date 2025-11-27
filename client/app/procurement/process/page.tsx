"use client";

import { useEffect, useState } from "react";
import GateEntryList from "@/components/gate-entry-list";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

export default function GateEntryPage() {
  const [entries, setEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [page, setPage] = useState(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState(1);

  // ✅ TAB STATE MOVED HERE
  const [activeTab, setActiveTab] = useState<"pending" | "grn">("pending");

  const [totalCount, setTotalCount] = useState(0);


  // 🔄 Fetch gate entries based on tab
  const loadGateEntries = async () => {
    try {
      setIsLoading(true);

      let data;

      if (activeTab === "pending") {
        data = await GateEntryPointService.getGateEntryPoPending(page, limit);
      } else {
        data = await GateEntryPointService.getGateEntryByInvoiceUpload(page, limit);
      }

      setEntries(data.entries || []);
      console.log(data,"chekcing count ...");
      setTotalPages(data.total_pages || 1);
      setTotalCount(data.total_count || 0);

    } catch (err) {
      console.error("Failed to load gate entries:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Reload when page or tab changes
  useEffect(() => {
    loadGateEntries();
  }, [page, activeTab]);

  return (
    <GateEntryList
      entries={entries}
      isLoading={isLoading}
      page={page}
      totalPages={totalPages}
      setPage={setPage}
      reload={loadGateEntries}
      total_count={totalCount}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      setActiveTab={setActiveTab} // ✅ pass control
    />
  );
}
