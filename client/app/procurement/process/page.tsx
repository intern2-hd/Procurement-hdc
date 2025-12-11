"use client";

import { useEffect, useState, useRef } from "react";
import GateEntryList from "@/components/gate-entry-list";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { useSearchParams, useRouter, usePathname } from "next/navigation";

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

  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const initialTab =
    (searchParams.get("tab") as TabType) || "pending";

  const [activeTab, setActiveTab] = useState<TabType>(initialTab);

  // For debouncing router.replace
  const updateTimer = useRef<NodeJS.Timeout | null>(null);

  // ---------------------------------------------------------
  // Fetch entries
  // ---------------------------------------------------------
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
          data = await GateEntryPointService.getGateEntryByChallanUpload(page,limit);
          console.log(">>> Challan Data Loaded:", data); // 👈 DEBUG
          break;  

        case "challan-uploaded":
          data = await GateEntryPointService.getGateEntryByChallanUpload(page, limit);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, activeTab]);

  // ---------------------------------------------------------
  // Sync URL (Production-Ready: debounced + SSR-safe)
  // ---------------------------------------------------------
  useEffect(() => {
    if (!pathname) return; // Avoid SSR issues

    if (updateTimer.current) clearTimeout(updateTimer.current);

    updateTimer.current = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", activeTab);
      params.set("page", String(page));

      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }, 150);
  }, [activeTab, page]);

  // Reset page when tab changes (UX-friendly)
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
