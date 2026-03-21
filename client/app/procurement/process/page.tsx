"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation"; // 🚀 Add this
import dynamic from "next/dynamic";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

const GateEntryList = dynamic(() => import("@/components/gate-entry-list"), { ssr: false });

type TabType =
  | "pending"
  | "invoice-uploaded"
  | "QC Pending"
  | "challan-uploaded"
  | "grn-uploaded"
  | "closed";

export default function GateEntryPage() {
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as TabType) || "pending"; // 🚀 Read from URL

  const [entries, setEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Set initial state from URL param
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);

  // 🚀 Optional: Sync activeTab state if URL changes (useful for browser back/forward)
  useEffect(() => {
    const tabFromUrl = searchParams.get("tab") as TabType;
    if (tabFromUrl && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
    }
  }, [searchParams]);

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
        case "QC Pending":
          data = await GateEntryPointService.getGateEntryByQCPending(page, limit);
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