"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

const GateEntryList = dynamic(() => import("@/components/gate-entry-list"), { ssr: false });

type TabType =
  | "pending"
  | "invoice-uploaded"
  | "challan-uploaded"
  | "grn-uploaded"
  | "closed";

export default function GateEntryPage() {
  const [entries, setEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [page, setPage] = useState<number>(1);
  const limit = 20;

  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<TabType>("pending");

  // -----------------------------
  // Fetch entries
  // -----------------------------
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
        case "challan-uploaded":
          data = await GateEntryPointService.getGateEntryByChallanUpload(page, limit);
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

      setEntries(data.entries ?? []);
      setTotalPages(data.total_pages ?? 1);
      setTotalCount(data.total_count ?? 0);
    } catch (err) {
      console.error("Error loading gate entries:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadGateEntries();
  }, [page, activeTab]);

  // Reset page when tab changes
  useEffect(() => {
    setPage(1);
  }, [activeTab]);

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
