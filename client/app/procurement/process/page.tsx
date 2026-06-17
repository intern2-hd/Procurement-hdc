"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

const GateEntryList = dynamic(() => import("@/components/gate-entry-list"), {
  ssr: false,
});

type TabType =
  | "pending"
  | "invoice-uploaded"
  | "QC Pending"
  | "challan-uploaded"
  | "grn-uploaded"
  | "closed"
  | "qc-review";

// 1. Move the logic into a separate internal component 🚀
function GateEntryProcessContent() {
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as TabType) || "pending";

  const [entries, setEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);
  const [isLoaded, setIsLoaded] = useState(false);

  // 🔍 Global search state — lifted up so it drives API calls, not client-side filtering
  const [searchText, setSearchText] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const storedTab = sessionStorage.getItem("procurement_process_activeTab") as TabType;
      const urlTab = searchParams.get("tab") as TabType;
      const tabToSet = urlTab || storedTab;

      const validTabs: TabType[] = [
        "pending",
        "invoice-uploaded",
        "QC Pending",
        "challan-uploaded",
        "grn-uploaded",
        "closed",
        "qc-review",
      ];

      if (tabToSet && validTabs.includes(tabToSet)) {
        setActiveTab(tabToSet);
      }
    }
    setIsLoaded(true);
  }, [searchParams]);

  useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      sessionStorage.setItem("procurement_process_activeTab", activeTab);
    }
  }, [activeTab, isLoaded]);

  const loadGateEntries = useCallback(async () => {
    try {
      setIsLoading(true);
      const search = searchText.trim() || undefined;
      let data;
      switch (activeTab) {
        case "pending":
          data = await GateEntryPointService.getGateEntryPoPending(
            page,
            limit,
            search,
          );
          break;
        case "invoice-uploaded":
          data = await GateEntryPointService.getGateEntryByInvoiceUpload(
            page,
            limit,
            search,
          );
          break;
        case "QC Pending":
          data = await GateEntryPointService.getGateEntryByQCPending(
            page,
            limit,
            search,
          );
          break;
        case "challan-uploaded":
          data = await GateEntryPointService.getGateEntryByChallanUpload(
            page,
            limit,
            search,
          );
          break;
        case "grn-uploaded":
          data = await GateEntryPointService.getGateEntryByGrnUpload(
            page,
            limit,
            search,
          );
          break;
        case "closed":
          data = await GateEntryPointService.getGateEntryByClosed(
            page,
            limit,
            search,
          );
          break;
        case "qc-review":
          data = await GateEntryPointService.getQcReviews(
            page,
            limit,
            search,
          );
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
  }, [page, activeTab, searchText]);

  // Re-fetch whenever page, tab, or search changes
  useEffect(() => {
    loadGateEntries();
  }, [loadGateEntries]);

  // Reset to page 1, clear counts, and set loading when tab changes
  useEffect(() => {
    setPage(1);
    setTotalCount(0);
    setIsLoading(true);
  }, [activeTab]);

  // Reset to page 1 when search text changes
  useEffect(() => {
    setPage(1);
  }, [searchText]);

  const handleTabChange = useCallback((tab: TabType) => {
    setActiveTab(tab);
    setTotalCount(0);
    setIsLoading(true);
  }, []);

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
      setActiveTab={handleTabChange}
      searchText={searchText}
      setSearchText={setSearchText}
    />
  );
}

// 2. The main export wraps the content in Suspense 🚀
export default function GateEntryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-sm font-bold text-slate-500 animate-pulse uppercase tracking-widest">
            Loading Process Tabs...
          </div>
        </div>
      }
    >
      <GateEntryProcessContent />
    </Suspense>
  );
}
