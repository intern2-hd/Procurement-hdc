"use client";

import { useEffect, useState } from "react";
import GateEntryList from "@/components/gate-entry-list";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

type TabType = "pending" | "invoice-uploaded" | "grn-uploaded" | "closed";

export default function GateEntryPage() {
  const [entries, setEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [page, setPage] = useState(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState(1);

  const [activeTab, setActiveTab] = useState<TabType>("pending");
  const [totalCount, setTotalCount] = useState(0);

  const loadGateEntries = async () => {
    try {
      setIsLoading(true);
      let data;

      switch (activeTab) {
        case "pending":
          data = await GateEntryPointService.getGateEntryPoPending(page, limit);
          break;

        case "invoice-uploaded":
          data = await GateEntryPointService.getGateEntryByInvoiceUpload(page, limit);
          break;

        case "grn-uploaded":
          data = await GateEntryPointService.getGateEntryByGrnUpload(page, limit);
          break;

        case "closed":
          data = await GateEntryPointService.getGateEntryByClosed(page, limit);
          break;

        default:
          data = { entries: [], total_pages: 1, total_count: 0 };
      }

      setEntries(data.entries || []);
      setTotalPages(data.total_pages || 1);
      setTotalCount(data.total_count || 0);

    } catch (err) {
      console.error("Failed to load gate entries:", err);
    } finally {
      setIsLoading(false);
    }
  };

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
    />
  );
}
