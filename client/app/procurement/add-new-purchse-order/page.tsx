"use client";
import { useEffect, useMemo, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import {OpenPurchaseOrderService} from "@/middleware/services/procurement/OpenPurchaseOrderService";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { UsersService } from "@/middleware";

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
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { Button } from "@/components/ui/button";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { toast } from "sonner";
import { User } from "@/middleware/models/User";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import { OprTable } from "@/components/Npo-table";

import { PODetail } from "@/components/poDeatils";





export default function OpenPurchaseOrderPage(){
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [allPos, setAllPos] = useState<Array<Opr>>([]);
  const [selectedPO, setSelectedPO] = useState<Opr | null>(null);


  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);

  const {  globalPoLocation ,globalPoRemarks,setDropdowns } =
    useProcurementDropdownStore();

    const loadAllData = async () => {
        const valid = await validationToken();
        if (!valid) {
          router.push("/auth/login");
        }
    
        
        let Pos = globalPoLocation;
        
    
        try {
          // Get all required data
          const mrRes = await (showAll ? OpenPurchaseOrderService.getAllOpenPurchaseOrders() : OpenPurchaseOrderService.getAllNewOpenPurchaseOrders());
          
          
          const [PosRes] = await Promise.all([
            
            fetchIfEmpty(Pos, OpenPurchaseOrderService.getAllOpenPurchaseOrders),
            
          ]);
          Pos = PosRes;
          
          

          setDropdowns({
            globalPoLocation: Pos
      });

      // Create lookup maps
      const PosMap = Object.fromEntries(Pos.map((v) => [v.order_number, v.item_name]));




      const updatedPos = mrRes.map((Po) => ({
        ...Po,
        
       
        date: convertDateFormat(Po.date),
        }));
      

      

      // Update States
      setAllPos(updatedPos);
      
     
    } catch (error) {
      setAllPos([]);
      console.error(`OprData Fetching Error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    loadAllData();
  }, [showAll]);


  const filteredPOs = useMemo(() => {
  const term = searchTerm.trim().toLowerCase();
  if (!term) return allPos;

  return allPos.filter((po) => {
    const orderMatch = po.order_number?.toLowerCase().includes(term);
    const itemMatch = po.item_name?.toLowerCase().includes(term);
    const remarksMatch = po.remarks?.toLowerCase().includes(term);
    const partyName = po.party_name?.toLowerCase().includes(term);
    const idMatch = String(po.order_number || "").includes(term);

    return orderMatch || itemMatch || remarksMatch || partyName || idMatch;
  });
}, [allPos, searchTerm]);

  const handleFileUpload = async (file: File) => {
    try {
      const res = await OpenPurchaseOrderService.postBulkOpenPurchseOrders(file);
      toast.success("File uploaded successfully!");
    } catch (err: any) {
      console.error("Inventory Uploading Error: ", err);
      if (err.status == 422) {
        toast.error("Wrong File Structure");
      } else if (err.status == 400) {
        toast.error("Unsupported File Format");
      } else {
        toast.error(err.message);
      }
    }
  };

  const rows = Array.from({ length: 9 });
  const cols = Array.from({ length: 10 });

  if (isLoading) {
    return (
      <div className="overflow-x-auto">
        {/* Skeleton on loading */}
        <div className="mt-20"></div>
        <Table>
          <TableHeader>
            <TableRow>
              {cols.map((_, colIndex) => (
                <TableHead key={colIndex}>
                  <Skeleton className="h-4 w-24 mx-auto" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((_, rowIndex) => (
              <TableRow key={rowIndex}>
                {cols.map((_, colIndex) => (
                  <TableCell key={colIndex}>
                    <Skeleton className="h-4 w-20 mx-auto" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }


    return(
        <>
        
        
            

             {selectedPO ? (
        <div className="p-4">
          <Button variant="outline" onClick={() => setSelectedPO(null)}>
            ← Back to list
          </Button>
          <PODetail po={selectedPO} />
        </div>
      ) : (
        <Tabs
          defaultValue={showAll ? "all" : "new"}
          onValueChange={(value) => {
            const isAll = value === "all";
            setIsLoading(true);
            setShowAll(isAll);
          }}
          className="w-full"
        >
          <div className="flex items-center gap-4 my-5 justify-between">
            <div className="flex items-center gap-4">
            <h2 className="text-3xl font-semibold">POs</h2>
            <TabsList className="p-1">
              <TabsTrigger value="new">Open POs</TabsTrigger>
              <TabsTrigger value="all">All POs</TabsTrigger>
            </TabsList>
            </div>
            <div className="flex items-center gap-4">
            <Button onClick={() => setUploadDialogOpen(true)}>
              Upload Inventory
            </Button>
            <UploadFileDialog
              onUpload={handleFileUpload}
              open={uploadDialogOpen}
              setOpen={setUploadDialogOpen}
            />
            </div>
          </div>

          <TabsContent value={showAll ? "all" : "new"} className="mt-0">
            <OprTable data={filteredPOs} onSelect={setSelectedPO} />

          </TabsContent>
        </Tabs>
      )}
        </>
    )
        }
    
    