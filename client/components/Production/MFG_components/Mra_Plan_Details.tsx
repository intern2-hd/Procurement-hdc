"use client";

import { useState, useEffect, useMemo } from "react";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  Accordion, 
  AccordionContent, 
  AccordionItem, 
  AccordionTrigger 
} from "@/components/ui/accordion";
import { 
  Search, 
  Loader2, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowDownRight,
  ImageIcon,
  Info,
  Package
} from "lucide-react";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Card, CardContent } from "@/components/ui/card";
import { 
  HoverCard, 
  HoverCardContent, 
  HoverCardTrigger 
} from "@/components/ui/hover-card";

export default function MraPlanDetails({ planId }) {
  const [loading, setLoading] = useState(true);
  const [mraItems, setMraItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    fetchMraData();
  }, [planId]);

  const fetchMraData = async () => {
    try {
      setLoading(true);
      const data = await ManufacturingPlanService.getMraDetails(planId);
      setMraItems(data || []);
    } catch (error) {
      console.error("Error fetching MRA:", error);
    } finally {
      setLoading(false);
    }
  };

  // --- Logic: Grouping and Filtering (Null-Safe) ---
  const groupedData = useMemo(() => {
    const search = searchTerm.toLowerCase();
    
    const filtered = mraItems.filter(item => {
      const sku = item.component_sku?.toLowerCase() || "";
      const name = item.component_name?.toLowerCase() || "";
      const parent = item.parent_sku?.toLowerCase() || "";
      return sku.includes(search) || name.includes(search) || parent.includes(search);
    });

    const groups: Record<string, any> = {};
    filtered.forEach(item => {
      const key = item.parent_sku || "Unassigned";
      if (!groups[key]) {
        groups[key] = {
          sku: key,
          name: item.parent_name || "Unknown Product",
          image: item.parent_image,
          components: []
        };
      }
      groups[key].components.push(item);
    });
    return Object.values(groups);
  }, [mraItems, searchTerm]);

  const totalShortages = mraItems.filter(i => (i.shortage || 0) > 0).length;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4">
        <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
        <p className="text-slate-500 font-medium italic">Processing MRA Rows...</p>
      </div>
    );
  }

  if (mraItems.length === 0) {
    return (
      <Card className="border-dashed border-2 bg-slate-50/50">
        <CardContent className="flex flex-col items-center py-16 text-center space-y-3">
          <AlertTriangle className="h-10 w-10 text-amber-400" />
          <p className="text-slate-700 font-bold text-lg">No MRA Data Available</p>
          <p className="text-slate-500 text-sm">Upload the Tally Excel report to see material requirements.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* --- TOOLBAR --- */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input 
            placeholder="Search SKU, Name or Parent..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 bg-white"
          />
        </div>
        <div className="flex gap-4 px-2">
          <div className="text-right">
            <p className="text-[10px] text-slate-400 uppercase font-bold">Total Items</p>
            <p className="text-sm font-bold">{mraItems.length}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-slate-400 uppercase font-bold">Shortages</p>
            <p className={`text-sm font-bold ${totalShortages > 0 ? 'text-red-600' : 'text-green-600'}`}>
              {totalShortages} Items
            </p>
          </div>
        </div>
      </div>

      {/* --- GROUPED ACCORDION VIEW --- */}
      <Accordion type="multiple" className="space-y-3">
        {groupedData.map((group) => (
          <AccordionItem key={group.sku} value={group.sku} className="border rounded-xl bg-white px-4 shadow-sm overflow-hidden">
            <AccordionTrigger className="hover:no-underline py-4">
              <div className="flex items-center gap-4 text-left">
                <div className="h-12 w-12 rounded-lg border bg-slate-50 overflow-hidden flex-shrink-0">
                  {group.image ? (
                    <img src={group.image} className="object-cover w-full h-full" alt="" />
                  ) : (
                    <div className="flex items-center justify-center h-full text-slate-300"><ImageIcon size={20}/></div>
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-indigo-600 font-mono leading-none mb-1">{group.sku}</p>
                  <p className="text-sm font-semibold text-slate-800 line-clamp-1">{group.name}</p>
                  <p className="text-[10px] text-slate-400 uppercase tracking-tight">{group.components.length} components required</p>
                </div>
              </div>
            </AccordionTrigger>
            
            <AccordionContent className="pt-0 pb-4">
              <div className="rounded-lg border bg-slate-50/50 overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-100/50 hover:bg-slate-100/50">
                      <TableHead className="w-[50px] text-[11px] uppercase">Img</TableHead>
                      <TableHead className="text-[11px] uppercase">Component</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Required</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Tally Bal</TableHead>
                      <TableHead className="text-right text-[11px] uppercase font-bold">Net Required</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.components.map((item) => (
                      <TableRow key={item.id} className="bg-white hover:bg-slate-50/80">
                        <TableCell>
                          <HoverCard>
                            <HoverCardTrigger>
                              <div className="h-8 w-8 rounded border bg-white overflow-hidden cursor-help">
                                {item.component_image ? (
                                  <img src={item.component_image} className="object-cover w-full h-full" />
                                ) : (
                                  <ImageIcon className="h-full w-full p-2 text-slate-200" />
                                )}
                              </div>
                            </HoverCardTrigger>
                            <HoverCardContent className="w-80 p-4">
                               <div className="flex gap-4">
                                  <img src={item.component_image || "/placeholder.png"} className="h-20 w-20 rounded border object-cover" />
                                  <div className="space-y-1">
                                    <p className="font-bold text-sm text-indigo-600">{item.component_sku}</p>
                                    <p className="text-xs text-slate-500 leading-relaxed">
                                      {item.component_description || "No additional description available for this raw material."}
                                    </p>
                                  </div>
                               </div>
                            </HoverCardContent>
                          </HoverCard>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-slate-700">{item.component_sku}</span>
                            <span className="text-[10px] text-slate-500 line-clamp-1">{item.component_name}</span>
                            <span className="text-[9px] text-indigo-400 font-bold uppercase">{item.group}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium">
                          {item.required_qty?.toLocaleString()} <span className="text-slate-400">{item.uom}</span>
                        </TableCell>
                        <TableCell className="text-right text-xs text-slate-500">
                          {item.closing_balance?.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          {item.shortage > 0 ? (
                            <Badge variant="destructive" className="text-[10px] px-2 py-0 animate-pulse">
                              {item.shortage.toLocaleString()} {item.uom}
                            </Badge>
                          ) : (
                            <div className="flex items-center justify-end text-green-600 gap-1">
                               <CheckCircle2 size={14} />
                               <span className="text-[10px] font-bold uppercase">Stock OK</span>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      {groupedData.length === 0 && (
        <div className="text-center py-20 text-slate-400">
          <Package className="mx-auto h-12 w-12 opacity-10 mb-2" />
          <p>No components found for "{searchTerm}"</p>
        </div>
      )}
    </div>
  );
}