"use client";

import { useEffect, useState } from "react";
import GateEntryList from "@/components/gate-entry-list";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { useSearchParams,useRouter } from "next/navigation";


type TabType = "pending" | "invoice-uploaded" |"challan-uploaded" | "grn-uploaded" | "closed";

export default function GateEntryPage() {
  const [entries, setEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [page, setPage] = useState(1);
  const limit = 20;
  const [totalPages, setTotalPages] = useState(1);

  const searchParams = useSearchParams();
const router = useRouter();

const initialTab = (searchParams.get("tab") as TabType) || "pending";
const [activeTab, setActiveTab] = useState<TabType>(initialTab);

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
        
        case "challan-uploaded":
          data = await GateEntryPointService.getGateEntryByChallanUpload(page,limit);
          console.log(">>> Challan Data Loaded:", data); // 👈 DEBUG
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

  useEffect(() => {
  const params = new URLSearchParams(searchParams.toString());
  params.set("tab", activeTab);
  params.set("page", String(page));

  // Use the current pathname + updated query
  router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
}, [activeTab, page]);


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
