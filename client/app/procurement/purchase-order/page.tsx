"use client";

import React, { useEffect, useMemo, useState } from "react";
import { MRService } from "@/middleware/services/procurement/MRService";
import { useRouter } from "next/navigation";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { withAuth } from "@/components/auth/withAuth";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { FileX, Download, FileSpreadsheet } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { MR } from "@/middleware/models/procurement/MR";
import exp from "constants";

function PurchaseOrdersPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const isMobile = useIsMobile();

  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [allPOs, setAllPOs] = useState<Array<MR>>([]);
  const [noPOs, setNoPOs] = useState(false);
  const loadPOData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/vendor");
      return;
    }
    try {
      const data = await MRService.getPurchaseOrders();
      if (!data || data.length === 0) {
        setNoPOs(true);
        setAllPOs([]);
      } else {
        setAllPOs(data as MR[]);
        setNoPOs(false);
      }
    } catch (error: any) {
      if (error?.status === 204) {
        setNoPOs(true);
        setAllPOs([]);
      } else {
        console.error("Failed to fetch PO data", error);
      }
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    loadPOData();
  }, [showAll]);

  const handleInvoices = (mrId: number) => {
    router.push(`/procurement/purchase-order/${mrId}/invoices`);
  };

  const handleDownload = async (driveId: string) => {
    if (!driveId) {
      alert("No Drive ID available for this PO.");
      return;
    }

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/procurement/mr/purchase-order/download/${driveId}`,
        {
          method: "GET",
          headers: {
            // Include authorization header if required
            // 'Authorization': `Bearer ${yourToken}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "purchase_order.pdf";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error downloading the purchase order:", error);
      alert("Failed to download the Purchase Order.");
    }
  };

  const filteredPOs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return allPOs;
    return allPOs.filter((row) => {
      const poNumber = row.po_number?.toLowerCase() ?? "";
      const poDate = row.po_created_date?.toLowerCase() ?? "";
      return poNumber.includes(term) || poDate.includes(term);
    });
  }, [allPOs, searchTerm]);
  const rows = Array.from({ length: 6 });
  const cols = Array.from({ length: 3 });

  if (isLoading) {
    return (
      <div className="overflow-x-auto mt-20">
        <Table>
          <TableHeader>
            <TableRow>
              {cols.map((_, idx) => (
                <TableHead key={idx}>
                  <Skeleton className="h-4 w-24 mx-auto" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredPOs.map((row, index) => (
              <TableRow key={index}>
                <TableCell className="text-center">
                  {row.po_number || "-"}
                </TableCell>
                <TableCell className="text-center">
                  {row.po_created_date_formatted || row.po_created_date || "-"}
                </TableCell>
                <TableCell className="text-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleInvoices(row.id)}
                    className="inline-flex items-center justify-center"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    {!isMobile && "Invoices"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownload(row.po_drive_id!)} // safely assumed non-null
                    className="inline-flex items-center justify-center"
                  >
                    <Download className="w-4 h-4" />
                    {!isMobile && "Download"}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <>
      <Tabs
        defaultValue={showAll ? "all" : "new"}
        onValueChange={(val) => {
          setShowAll(val === "all");
          setIsLoading(true);
        }}
        className="w-full"
      >
        <div className="flex items-center gap-4 m-5 justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-3xl font-semibold">Purchase Orders</h2>
            {/* <TabsList className="p-1"> */}
            {/*   <TabsTrigger value="new">New POs</TabsTrigger> */}
            {/*   <TabsTrigger value="all">All POs</TabsTrigger> */}
            {/* </TabsList> */}
          </div>
        </div>

        <TabsContent value={showAll ? "all" : "new"} className="mt-0">
          {noPOs ? (
            <div className="p-6 flex flex-col items-center justify-center text-muted-foreground">
              <FileX className="w-12 h-12 mb-2 text-red-400" />
              <p className="text-sm font-medium">No purchase orders found.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-center">Purchase Order ID</TableHead>
                  <TableHead className="text-center">Created Date</TableHead>
                  <TableHead className="text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPOs.map((row, index) => (
                  <TableRow key={index}>
                    <TableCell className="text-center">
                      {row.po_number || "-"}
                    </TableCell>
                    <TableCell className="text-center">
                      {row.po_created_date_formatted || row.po_created_date || "-"}
                    </TableCell>
                    <TableCell className="text-center space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleInvoices(row.id)}
                        className="inline-flex items-center justify-center"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        {!isMobile && "Invoices"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownload(row.po_drive_id)}
                        className="inline-flex items-center justify-center"
                      >
                        <Download className="w-4 h-4" />
                        {!isMobile && "Download"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}

export default withAuth(PurchaseOrdersPage, [1, 2, 4, 7, 10]);
