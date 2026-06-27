"use client";

import { useEffect, useState, useCallback, Suspense, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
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
  const router = useRouter();

  const [entries, setEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<TabType>("pending");
  const isInitializedRef = useRef(false);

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
    isInitializedRef.current = true;
  }, [searchParams]);

  const [location, setLocation] = useState<string>("Ahmedabad");
  const [isLocationLoaded, setIsLocationLoaded] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const storedLoc = localStorage.getItem("procurement_process_location");
      if (storedLoc) {
        setLocation(storedLoc);
      }
      setIsLocationLoaded(true);
    }
  }, []);

  const handleLocationChange = useCallback((loc: string) => {
    setLocation(loc);
    if (typeof window !== "undefined") {
      localStorage.setItem("procurement_process_location", loc);
    }
  }, []);

  useEffect(() => {
    if (isInitializedRef.current && typeof window !== "undefined") {
      sessionStorage.setItem("procurement_process_activeTab", activeTab);
    }
  }, [activeTab]);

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
            location,
          );
          break;
        case "invoice-uploaded":
          data = await GateEntryPointService.getGateEntryByInvoiceUpload(
            page,
            limit,
            search,
            location,
          );
          break;
        case "QC Pending":
          data = await GateEntryPointService.getGateEntryByQCPending(
            page,
            limit,
            search,
            location,
          );
          break;
        case "challan-uploaded":
          data = await GateEntryPointService.getGateEntryByChallanUpload(
            page,
            limit,
            search,
            location,
          );
          break;
        case "grn-uploaded":
          data = await GateEntryPointService.getGateEntryByGrnUpload(
            page,
            limit,
            search,
            location,
          );
          break;
        case "closed":
          data = await GateEntryPointService.getGateEntryByClosed(
            page,
            limit,
            search,
            location,
          );
          break;
        case "qc-review":
          data = await GateEntryPointService.getQcReviews(
            page,
            limit,
            search,
            undefined,
            location,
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
  }, [page, activeTab, searchText, location]);

  // Re-fetch whenever page, tab, search, or location changes
  useEffect(() => {
    if (isLocationLoaded) {
      loadGateEntries();
    }
  }, [loadGateEntries, isLocationLoaded]);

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

  // Reset to page 1 when location changes
  useEffect(() => {
    setPage(1);
  }, [location]);

  const handleTabChange = useCallback((tab: TabType) => {
    setActiveTab(tab);
    setTotalCount(0);
    setIsLoading(true);
    router.replace(`/procurement/process?tab=${tab}`, { scroll: false });
  }, [router]);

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
      location={location}
      setLocation={handleLocationChange}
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
