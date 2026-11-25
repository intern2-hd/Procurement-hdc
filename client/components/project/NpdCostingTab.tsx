"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Save,
  RefreshCw,
  Calculator,
  Package,
  Boxes,
  Percent,
  Truck,
  Wrench,
  Check,
  ChevronDown,
  Layers,
  Sparkles,
  Info,
  DollarSign,
  TrendingUp,
} from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { ProductsService } from "@/middleware/services/product-master/ProductsService";
import { Combobox } from "@/components/ui/combobox";

export interface CostingComponentRow {
  id: string;
  item_name: string;
  sku_code: string;
  product_id?: number | null;
  vendor: string;
  color: string;
  type: string;
  uom: string;
  bom: number;
  qty: number;
  unit_rate: number;
  total_rate: number;
  component_gst_pct: number;
  component_gst_amount: number;
  shipping_unit_rate: number;
  shipping_total: number;
  shipping_gst_pct: number;
  shipping_gst_amount: number;
  labor_unit_rate: number;
  labor_total: number;
  labor_gst_pct: number;
  labor_gst_amount: number;
  total_cost: number;
  total_gst: number;
  total_inc_gst: number;
  cop_per_unit: number;
  cop_inc_gst_per_unit?: number;
}

const DEFAULT_PACKAGING_TEMPLATES: Omit<CostingComponentRow, "id" | "qty" | "total_rate" | "component_gst_amount" | "shipping_total" | "shipping_gst_amount" | "labor_total" | "labor_gst_amount" | "total_cost" | "total_gst" | "total_inc_gst" | "cop_per_unit" | "cop_inc_gst_per_unit">[] = [
  {
    item_name: "Tags (1 pack of 2 tags)",
    sku_code: "",
    product_id: null,
    vendor: "",
    color: "",
    type: "Packaging",
    uom: "PCS",
    bom: 1,
    unit_rate: 0,
    component_gst_pct: 0,
    shipping_unit_rate: 0,
    shipping_gst_pct: 0,
    labor_unit_rate: 0,
    labor_gst_pct: 0,
  },
  {
    item_name: "Barcode Stickers (3 in 1)",
    sku_code: "",
    product_id: null,
    vendor: "",
    color: "",
    type: "Packaging",
    uom: "PCS",
    bom: 1,
    unit_rate: 0,
    component_gst_pct: 0,
    shipping_unit_rate: 0,
    shipping_gst_pct: 0,
    labor_unit_rate: 0,
    labor_gst_pct: 0,
  },
  {
    item_name: "Polybag (Zip lock)",
    sku_code: "",
    product_id: null,
    vendor: "",
    color: "",
    type: "Packaging",
    uom: "PCS",
    bom: 1,
    unit_rate: 0,
    component_gst_pct: 0,
    shipping_unit_rate: 0,
    shipping_gst_pct: 0,
    labor_unit_rate: 0,
    labor_gst_pct: 0,
  },
  {
    item_name: "White Cardboard Box",
    sku_code: "",
    product_id: null,
    vendor: "",
    color: "",
    type: "Packaging",
    uom: "PCS",
    bom: 1,
    unit_rate: 0,
    component_gst_pct: 0,
    shipping_unit_rate: 0,
    shipping_gst_pct: 0,
    labor_unit_rate: 0,
    labor_gst_pct: 0,
  },
  {
    item_name: "Corrugated Box (Master Outer Box)",
    sku_code: "",
    product_id: null,
    vendor: "",
    color: "",
    type: "Packaging",
    uom: "PCS",
    bom: 0.02,
    unit_rate: 0,
    component_gst_pct: 0,
    shipping_unit_rate: 0,
    shipping_gst_pct: 0,
    labor_unit_rate: 0,
    labor_gst_pct: 0,
  },
];

const UOM_OPTIONS = [
  "PCS",
  "MTR",
  "KGS",
  "SET",
  "PKT",
  "ROLLS",
  "GMS",
  "YARD",
  "PAIR",
  "DOZEN",
  "BOX",
];

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

function computeRowCalculations(
  row: Partial<CostingComponentRow>,
  moq: number
): CostingComponentRow {
  const bom = Math.max(0, Number(row.bom || 0));
  const effectiveMoq = Math.max(1, Number(moq || 1000));
  
  // QTY = BOM * Launch MOQ
  const qty = Number((bom * effectiveMoq).toFixed(4));
  
  // Material
  const unit_rate = Math.max(0, Number(row.unit_rate || 0));
  const total_rate = Number((qty * unit_rate).toFixed(2));
  const component_gst_pct = Math.max(0, Number(row.component_gst_pct || 0));
  const component_gst_amount = Number(((total_rate * component_gst_pct) / 100).toFixed(2));

  // Shipping
  const shipping_unit_rate = Math.max(0, Number(row.shipping_unit_rate || 0));
  const shipping_total = Number((qty * shipping_unit_rate).toFixed(2));
  const shipping_gst_pct = Math.max(0, Number(row.shipping_gst_pct || 0));
  const shipping_gst_amount = Number(((shipping_total * shipping_gst_pct) / 100).toFixed(2));

  // Labor
  const labor_unit_rate = Math.max(0, Number(row.labor_unit_rate || 0));
  const labor_total = Number((qty * labor_unit_rate).toFixed(2));
  const labor_gst_pct = Math.max(0, Number(row.labor_gst_pct || 0));
  const labor_gst_amount = Number(((labor_total * labor_gst_pct) / 100).toFixed(2));

  // Totals
  const total_cost = Number((total_rate + shipping_total + labor_total).toFixed(2));
  const total_gst = Number(
    (component_gst_amount + shipping_gst_amount + labor_gst_amount).toFixed(2)
  );
  const total_inc_gst = Number((total_cost + total_gst).toFixed(2));
  const cop_per_unit = Number((total_cost / effectiveMoq).toFixed(2));
  const cop_inc_gst_per_unit = Number((total_inc_gst / effectiveMoq).toFixed(2));

  return {
    id: row.id || `row-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    item_name: row.item_name || "",
    sku_code: row.sku_code || "",
    product_id: row.product_id ?? null,
    vendor: row.vendor || "",
    color: row.color || "",
    type: row.type || "Raw Material",
    uom: row.uom || "PCS",
    bom,
    qty,
    unit_rate,
    total_rate,
    component_gst_pct,
    component_gst_amount,
    shipping_unit_rate,
    shipping_total,
    shipping_gst_pct,
    shipping_gst_amount,
    labor_unit_rate,
    labor_total,
    labor_gst_pct,
    labor_gst_amount,
    total_cost,
    total_gst,
    total_inc_gst,
    cop_per_unit,
    cop_inc_gst_per_unit,
  };
}

function formatINR(val: number): string {
  if (isNaN(val) || val === null || val === undefined) return "₹0.00";
  return (
    "₹" +
    val.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

interface NpdCostingTabProps {
  ticketId: number;
  ticketName?: string;
  isReadOnly?: boolean;
}

export default function NpdCostingTab({
  ticketId,
  ticketName,
  isReadOnly = false,
}: NpdCostingTabProps) {
  const queryClient = useQueryClient();

  const [launchMoq, setLaunchMoq] = useState<number>(1000);
  const [productComponents, setProductComponents] = useState<CostingComponentRow[]>([]);
  const [packagingComponents, setPackagingComponents] = useState<CostingComponentRow[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Fetch Products for SKU Dropdown
  const {
    data: allProducts = [],
    isLoading: isLoadingProducts,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["all-products-for-costing-dropdown"],
    queryFn: async () => {
      try {
        const res = await ProductsService.getAllProducts();
        return Array.isArray(res) ? res : [];
      } catch (err) {
        console.error("Failed to load products for costing dropdown:", err);
        return [];
      }
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  // Prepare dropdown options - prioritize products linked to this ticket
  const productComboboxOptions = useMemo(() => {
    const list = [...allProducts];
    list.sort((a: any, b: any) => {
      const aIsTicket = a.npd_ticket_id === Number(ticketId) ? 1 : 0;
      const bIsTicket = b.npd_ticket_id === Number(ticketId) ? 1 : 0;
      return bIsTicket - aIsTicket;
    });

    return list.map((p: any) => {
      const isThisTicket = p.npd_ticket_id === Number(ticketId);
      const tag = isThisTicket ? `⭐ [NPD #${ticketId}] ` : "";
      return {
        value: p.sku || String(p.id),
        label: `${tag}${p.sku || ""} | ${p.name || ""}`.trim(),
      };
    });
  }, [allProducts, ticketId]);

  // Fetch Existing Costing Data
  const {
    data: costingRes,
    isLoading: isLoadingCosting,
    refetch: refetchCosting,
  } = useQuery({
    queryKey: ["npd-ticket-costing", ticketId],
    queryFn: () => NpdTicketServices.getCosting(ticketId),
    enabled: !!ticketId,
  });

  // Load and initialize data
  useEffect(() => {
    const costing = costingRes?.data;
    if (costing) {
      const moq = Number(costing.launch_moq || 1000);
      setLaunchMoq(moq);
      
      const loadedProducts = Array.isArray(costing.product_components)
        ? costing.product_components.map((r: any) => computeRowCalculations(r, moq))
        : [];
      setProductComponents(loadedProducts);

      const loadedPackaging = Array.isArray(costing.packaging_components) && costing.packaging_components.length > 0
        ? costing.packaging_components.map((r: any) => computeRowCalculations(r, moq))
        : DEFAULT_PACKAGING_TEMPLATES.map((tmpl) => computeRowCalculations(tmpl, moq));
      setPackagingComponents(loadedPackaging);

      setLastSavedAt(costing.updated_at || costing.created_at || null);
      setIsDirty(false);
    } else if (costingRes && !costing) {
      // First time initialization: empty products, default packaging rows
      const moq = 1000;
      setLaunchMoq(moq);
      setProductComponents([]);
      setPackagingComponents(
        DEFAULT_PACKAGING_TEMPLATES.map((tmpl) => computeRowCalculations(tmpl, moq))
      );
      setIsDirty(false);
    }
  }, [costingRes]);

  // Recalculate all row quantities whenever Launch MOQ changes
  const handleMoqChange = (newMoq: number) => {
    const validMoq = Math.max(1, newMoq);
    setLaunchMoq(validMoq);
    setIsDirty(true);
    setProductComponents((prev) =>
      prev.map((r) => computeRowCalculations(r, validMoq))
    );
    setPackagingComponents((prev) =>
      prev.map((r) => computeRowCalculations(r, validMoq))
    );
  };

  // Add Product Component Row
  const handleAddProductComponent = () => {
    const newRow = computeRowCalculations(
      {
        item_name: "",
        sku_code: "",
        product_id: null,
        vendor: "",
        color: "",
        type: "Raw Material",
        uom: "PCS",
        bom: 1,
        unit_rate: 0,
        component_gst_pct: 0,
        shipping_unit_rate: 0,
        shipping_gst_pct: 0,
        labor_unit_rate: 0,
        labor_gst_pct: 0,
      },
      launchMoq
    );
    setProductComponents((prev) => [...prev, newRow]);
    setIsDirty(true);
  };

  // Add Packaging Component Row
  const handleAddPackagingComponent = () => {
    const newRow = computeRowCalculations(
      {
        item_name: "",
        sku_code: "",
        product_id: null,
        vendor: "",
        color: "",
        type: "Packaging",
        uom: "PCS",
        bom: 1,
        unit_rate: 0,
        component_gst_pct: 0,
        shipping_unit_rate: 0,
        shipping_gst_pct: 0,
        labor_unit_rate: 0,
        labor_gst_pct: 0,
      },
      launchMoq
    );
    setPackagingComponents((prev) => [...prev, newRow]);
    setIsDirty(true);
  };

  // Delete Row
  const handleDeleteRow = (section: "product" | "packaging", id: string) => {
    if (section === "product") {
      setProductComponents((prev) => prev.filter((r) => r.id !== id));
    } else {
      setPackagingComponents((prev) => prev.filter((r) => r.id !== id));
    }
    setIsDirty(true);
  };

  // Update Field in Product or Packaging Row
  const handleUpdateRowField = (
    section: "product" | "packaging",
    id: string,
    field: keyof CostingComponentRow,
    value: any
  ) => {
    const updater = (prev: CostingComponentRow[]) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updatedRaw = { ...row, [field]: value };
        return computeRowCalculations(updatedRaw, launchMoq);
      });

    if (section === "product") {
      setProductComponents(updater);
    } else {
      setPackagingComponents(updater);
    }
    setIsDirty(true);
  };

  // Handle SKU Selection from Dropdown
  const handleSelectSku = async (
    section: "product" | "packaging",
    id: string,
    skuValue: string
  ) => {
    if (!skuValue) {
      handleUpdateRowField(section, id, "sku_code", "");
      return;
    }

    const cleanSku = skuValue.trim().toUpperCase();
    let matchedProduct = allProducts.find(
      (p: any) =>
        (p.sku && p.sku.trim().toUpperCase() === cleanSku) ||
        String(p.id) === skuValue.trim()
    );

    // If product was just created and not yet in cached list, query on-demand
    if (!matchedProduct) {
      try {
        const freshRes = await ProductsService.getProducts(1, 10, skuValue.trim());
        const found = freshRes?.products?.find(
          (p: any) =>
            (p.sku && p.sku.trim().toUpperCase() === cleanSku) ||
            String(p.id) === skuValue.trim()
        );
        if (found) {
          matchedProduct = found;
          refetchProducts();
        }
      } catch (err) {
        console.warn("Could not find product on demand:", err);
      }
    }

    const updater = (prev: CostingComponentRow[]) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (!matchedProduct) {
          return computeRowCalculations(
            { ...row, sku_code: skuValue },
            launchMoq
          );
        }

        // Auto-fill details from product table
        const rawType =
          typeof matchedProduct.type === "string"
            ? (matchedProduct.type.toLowerCase().includes("packaging")
                ? "Packaging"
                : matchedProduct.type.toLowerCase().includes("raw")
                ? "Raw Material"
                : matchedProduct.type)
            : (matchedProduct as any).type?.value || (section === "packaging" ? "Packaging" : "Raw Material");

        // Purchase Unit Rate from breakdown or COP
        const purRate =
          matchedProduct.purchase_unit_rate !== undefined &&
          matchedProduct.purchase_unit_rate !== null &&
          Number(matchedProduct.purchase_unit_rate) > 0
            ? Number(matchedProduct.purchase_unit_rate)
            : Number(
                matchedProduct.cop ||
                matchedProduct.landing_price ||
                0
              );

        // Component GST %: respect saved purchase_gst_pct if available, else default to 18 if rate exists, else 0
        const purGst =
          matchedProduct.purchase_gst_pct !== undefined &&
          matchedProduct.purchase_gst_pct !== null &&
          Number(matchedProduct.purchase_gst_pct) > 0
            ? Number(matchedProduct.purchase_gst_pct)
            : (purRate > 0 ? 18 : 0);

        // Shipping Rate & GST %
        const shipRate =
          matchedProduct.shipping_unit_rate !== undefined &&
          matchedProduct.shipping_unit_rate !== null &&
          Number(matchedProduct.shipping_unit_rate) > 0
            ? Number(matchedProduct.shipping_unit_rate)
            : 0;

        const shipGst =
          matchedProduct.shipping_gst_pct !== undefined &&
          matchedProduct.shipping_gst_pct !== null &&
          Number(matchedProduct.shipping_gst_pct) > 0
            ? Number(matchedProduct.shipping_gst_pct)
            : (shipRate > 0 ? 18 : 0);

        // Labor Rate & GST %
        const labRate =
          matchedProduct.labor_unit_rate !== undefined &&
          matchedProduct.labor_unit_rate !== null &&
          Number(matchedProduct.labor_unit_rate) > 0
            ? Number(matchedProduct.labor_unit_rate)
            : 0;

        const labGst =
          matchedProduct.labor_gst_pct !== undefined &&
          matchedProduct.labor_gst_pct !== null &&
          Number(matchedProduct.labor_gst_pct) > 0
            ? Number(matchedProduct.labor_gst_pct)
            : (labRate > 0 ? 18 : 0);

        const updatedRaw = {
          ...row,
          product_id: matchedProduct.id,
          sku_code: matchedProduct.sku || skuValue,
          item_name: matchedProduct.name || row.item_name || matchedProduct.sku,
          color: matchedProduct.color || row.color || "",
          type: rawType,
          uom: matchedProduct.unit_of_measure || row.uom || "PCS",
          unit_rate: purRate,
          component_gst_pct: purGst,
          shipping_unit_rate: shipRate,
          shipping_gst_pct: shipGst,
          labor_unit_rate: labRate,
          labor_gst_pct: labGst,
        };

        return computeRowCalculations(updatedRaw, launchMoq);
      });

    if (section === "product") {
      setProductComponents(updater);
    } else {
      setPackagingComponents(updater);
    }
    setIsDirty(true);
  };

  // Section 2 & 3 Subtotals
  const productSubtotals = useMemo(() => {
    return productComponents.reduce(
      (acc, r) => ({
        total_rate: acc.total_rate + r.total_rate,
        shipping_total: acc.shipping_total + r.shipping_total,
        labor_total: acc.labor_total + r.labor_total,
        total_cost: acc.total_cost + r.total_cost,
        total_gst: acc.total_gst + r.total_gst,
        total_inc_gst: acc.total_inc_gst + r.total_inc_gst,
      }),
      {
        total_rate: 0,
        shipping_total: 0,
        labor_total: 0,
        total_cost: 0,
        total_gst: 0,
        total_inc_gst: 0,
      }
    );
  }, [productComponents]);

  const packagingSubtotals = useMemo(() => {
    return packagingComponents.reduce(
      (acc, r) => ({
        total_rate: acc.total_rate + r.total_rate,
        shipping_total: acc.shipping_total + r.shipping_total,
        labor_total: acc.labor_total + r.labor_total,
        total_cost: acc.total_cost + r.total_cost,
        total_gst: acc.total_gst + r.total_gst,
        total_inc_gst: acc.total_inc_gst + r.total_inc_gst,
      }),
      {
        total_rate: 0,
        shipping_total: 0,
        labor_total: 0,
        total_cost: 0,
        total_gst: 0,
        total_inc_gst: 0,
      }
    );
  }, [packagingComponents]);

  // Grand Summary Calculations
  const grandSummary = useMemo(() => {
    const grand_total_rate = productSubtotals.total_rate + packagingSubtotals.total_rate;
    const grand_shipping_total =
      productSubtotals.shipping_total + packagingSubtotals.shipping_total;
    const grand_labor_total =
      productSubtotals.labor_total + packagingSubtotals.labor_total;
    const grand_total_cost =
      productSubtotals.total_cost + packagingSubtotals.total_cost;
    const grand_total_gst =
      productSubtotals.total_gst + packagingSubtotals.total_gst;
    const grand_total_inc_gst =
      productSubtotals.total_inc_gst + packagingSubtotals.total_inc_gst;

    const cop_per_unit =
      launchMoq > 0 ? Number((grand_total_cost / launchMoq).toFixed(2)) : 0;
    const cop_inc_gst_per_unit =
      launchMoq > 0 ? Number((grand_total_inc_gst / launchMoq).toFixed(2)) : 0;

    return {
      product: {
        ...productSubtotals,
        cop_per_unit:
          launchMoq > 0
            ? Number((productSubtotals.total_cost / launchMoq).toFixed(2))
            : 0,
        cop_inc_gst_per_unit:
          launchMoq > 0
            ? Number((productSubtotals.total_inc_gst / launchMoq).toFixed(2))
            : 0,
      },
      packaging: {
        ...packagingSubtotals,
        cop_per_unit:
          launchMoq > 0
            ? Number((packagingSubtotals.total_cost / launchMoq).toFixed(2))
            : 0,
        cop_inc_gst_per_unit:
          launchMoq > 0
            ? Number((packagingSubtotals.total_inc_gst / launchMoq).toFixed(2))
            : 0,
      },
      grand: {
        total_rate: grand_total_rate,
        shipping_total: grand_shipping_total,
        labor_total: grand_labor_total,
        total_cost: grand_total_cost,
        total_gst: grand_total_gst,
        total_inc_gst: grand_total_inc_gst,
        cop_per_unit,
        cop_inc_gst_per_unit,
      },
    };
  }, [productSubtotals, packagingSubtotals, launchMoq]);

  // Save Costing Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        launch_moq: launchMoq,
        status: "Draft",
        product_components: productComponents,
        packaging_components: packagingComponents,
        summary: grandSummary,
      };
      return await NpdTicketServices.saveCosting(ticketId, payload);
    },
    onSuccess: (res) => {
      toast.success("Costing & BOM saved successfully!");
      setIsDirty(false);
      setLastSavedAt(new Date().toISOString());
      queryClient.invalidateQueries({ queryKey: ["npd-ticket-costing", ticketId] });
    },
    onError: (err: any) => {
      console.error("Save Costing Error:", err);
      toast.error(err?.message || "Failed to save costing");
    },
  });

  const handleSave = () => {
    saveMutation.mutate();
  };

  if (isLoadingCosting) {
    return (
      <div className="p-8 text-center space-y-4">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
        <p className="text-xs text-gray-500 font-medium">Loading Costing & BOM Data...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Top Banner & Control Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 dark:from-purple-950/20 dark:via-indigo-950/20 dark:to-blue-950/20 border border-purple-100 dark:border-purple-900/40 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
              <Calculator className="text-purple-600" size={18} />
              Product Costing & Bill of Materials (BOM)
            </h3>
            {isDirty && (
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 animate-pulse">
                Unsaved Changes
              </span>
            )}
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Define launch MOQ, bill of materials, product sub-assemblies, and packaging components to calculate landed Cost of Production (COP).
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          {lastSavedAt && (
            <span className="text-[11px] text-gray-400 font-medium hidden md:inline">
              Saved {new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}

          <button
            onClick={() => refetchCosting()}
            disabled={saveMutation.isPending}
            className="p-2 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-xl transition-all shadow-sm"
            title="Reload from server"
          >
            <RefreshCw size={15} className={saveMutation.isPending ? "animate-spin" : ""} />
          </button>

          {!isReadOnly && (
            <button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-purple-500/25 active:scale-95 transition-all disabled:opacity-50"
            >
              <Save size={15} />
              {saveMutation.isPending ? "Saving..." : "Save Costing"}
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: LAUNCH MOQ */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/40 text-purple-600 flex items-center justify-center font-black text-sm">
              1
            </div>
            <div>
              <h4 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">
                Launch MOQ Section
              </h4>
              <p className="text-[11px] text-gray-500">
                Minimum order batch quantity. All component quantities automatically multiply by this MOQ value.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-bold text-gray-400">Presets:</span>
            {[500, 1000, 2500, 5000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleMoqChange(preset)}
                className={`text-xs px-2.5 py-1 rounded-lg font-bold border transition-all ${
                  launchMoq === preset
                    ? "bg-purple-600 text-white border-purple-600 shadow-sm"
                    : "bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100"
                }`}
              >
                {preset.toLocaleString()}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
          <div className="space-y-1.5 sm:col-span-1">
            <label className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
              Launch MOQ Quantity <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="number"
                min={1}
                value={launchMoq}
                onChange={(e) => handleMoqChange(Number(e.target.value))}
                className="w-full text-base font-black px-4 py-2.5 border-2 border-purple-300 dark:border-purple-700 rounded-xl bg-purple-50/30 dark:bg-purple-950/20 text-purple-950 dark:text-purple-100 focus:outline-none focus:ring-2 focus:ring-purple-500 transition-all"
                placeholder="e.g. 1000"
              />
              <span className="absolute right-4 top-3 text-xs font-bold text-purple-600 dark:text-purple-400">
                Units
              </span>
            </div>
          </div>

          <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-800">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">Product Items</span>
              <span className="text-lg font-black text-gray-900 dark:text-white mt-0.5 block">
                {productComponents.length}
              </span>
            </div>
            <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-800">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">Packaging Items</span>
              <span className="text-lg font-black text-gray-900 dark:text-white mt-0.5 block">
                {packagingComponents.length}
              </span>
            </div>
            <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-xl border border-purple-200 dark:border-purple-900">
              <span className="text-[10px] uppercase font-bold text-purple-600 block">Est. Landed COP</span>
              <span className="text-lg font-black text-purple-700 dark:text-purple-300 mt-0.5 block">
                {formatINR(grandSummary.grand.cop_per_unit)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: PRODUCTS COMPONENTS */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-gray-800 pb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 flex items-center justify-center font-black text-sm">
              2
            </div>
            <div>
              <h4 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">
                Products Components (BOM & Costing)
              </h4>
              <p className="text-[11px] text-gray-500">
                Raw materials, fabrics, trims, and assembly labor. Select approved SKU or type custom component.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                refetchProducts();
                toast.success("SKU list refreshed!");
              }}
              title="Refresh SKU Master List"
              className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 px-3 py-2 rounded-xl text-xs font-semibold active:scale-95 transition-all border border-gray-200 dark:border-gray-700"
            >
              <RefreshCw size={13} className={isLoadingProducts ? "animate-spin" : ""} /> Refresh SKUs
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleAddProductComponent}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 active:scale-95 transition-all"
              >
                <Plus size={14} /> + Add Component
              </button>
            )}
          </div>
        </div>

        {/* Product Components Table */}
        <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-inner">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1500px]">
              {/* Multi-tier Grouped Header */}
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] uppercase font-black tracking-wider text-center">
                  <th colSpan={5} className="bg-gray-100/80 dark:bg-gray-800/80 text-gray-700 dark:text-gray-300 py-2 border-r border-gray-200 dark:border-gray-700">
                    Component Identification & Attributes
                  </th>
                  <th colSpan={4} className="bg-blue-100/70 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 py-2 border-r border-blue-200 dark:border-blue-900">
                    Group 1: Material Rate & GST
                  </th>
                  <th colSpan={3} className="bg-amber-100/70 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 py-2 border-r border-amber-200 dark:border-amber-900">
                    Group 2: Shipping / Courier Charges
                  </th>
                  <th colSpan={3} className="bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 py-2 border-r border-emerald-200 dark:border-emerald-900">
                    Group 3: Labor Charges
                  </th>
                  <th colSpan={4} className="bg-purple-100/70 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 py-2">
                    Group 4: Total & Landed COP
                  </th>
                </tr>
                <tr className="bg-gray-50/90 dark:bg-gray-900 text-gray-600 dark:text-gray-400 text-[10px] uppercase font-bold tracking-wider border-b border-gray-200 dark:border-gray-800">
                  <th className="px-3 py-2.5 w-10 text-center">#</th>
                  <th className="px-3 py-2.5 min-w-[200px]">Item Name</th>
                  <th className="px-3 py-2.5 min-w-[190px]">SKU Code (From Master)</th>
                  <th className="px-3 py-2.5 min-w-[100px]">Type</th>
                  <th className="px-3 py-2.5 min-w-[80px]">UOM</th>
                  {/* Group 1 */}
                  <th className="px-3 py-2.5 min-w-[80px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">BOM Qty</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">Total QTY</th>
                  <th className="px-3 py-2.5 min-w-[95px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">Unit Rate (₹)</th>
                  <th className="px-3 py-2.5 min-w-[100px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">Total Rate (₹)</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 border-r border-gray-200 dark:border-gray-800">Comp GST%</th>
                  {/* Group 2 */}
                  <th className="px-3 py-2.5 min-w-[100px] bg-amber-50/30 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300">Per Unit Ship</th>
                  <th className="px-3 py-2.5 min-w-[100px] bg-amber-50/30 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300">Total Ship</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-amber-50/30 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300 border-r border-gray-200 dark:border-gray-800">Ship GST%</th>
                  {/* Group 3 */}
                  <th className="px-3 py-2.5 min-w-[100px] bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">Unit Labor</th>
                  <th className="px-3 py-2.5 min-w-[100px] bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">Total Labor</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 border-r border-gray-200 dark:border-gray-800">Labor GST%</th>
                  {/* Group 4 */}
                  <th className="px-3 py-2.5 min-w-[105px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300">Total Cost</th>
                  <th className="px-3 py-2.5 min-w-[95px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300">Total GST</th>
                  <th className="px-3 py-2.5 min-w-[110px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300">Total Inc GST</th>
                  <th className="px-3 py-2.5 min-w-[130px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300 text-right">Unit Cost (Excl. / Inc. GST)</th>
                  <th className="px-2 py-2.5 w-10 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {productComponents.length > 0 ? (
                  productComponents.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors"
                    >
                      <td className="px-3 py-2 text-center font-bold text-gray-400">
                        {idx + 1}
                      </td>

                      {/* Item Name (Editable text; or auto-filled from SKU) */}
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={row.item_name}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("product", row.id, "item_name", e.target.value)
                          }
                          placeholder="e.g. Satin Fabric / Thread"
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </td>

                      {/* SKU Code Dropdown from Product Master */}
                      <td className="px-2 py-2">
                        <Combobox
                          options={productComboboxOptions}
                          value={row.sku_code}
                          onChange={(val) => handleSelectSku("product", row.id, val)}
                          placeholder="Select approved SKU..."
                          searchPlaceholder="Search SKU or name..."
                          disabled={isReadOnly}
                          className="h-8 text-xs font-mono font-medium"
                        />
                      </td>

                      {/* Type */}
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={row.type}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("product", row.id, "type", e.target.value)
                          }
                          className="w-full text-xs px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none"
                        />
                      </td>

                      {/* UOM */}
                      <td className="px-2 py-2">
                        <select
                          value={row.uom}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("product", row.id, "uom", e.target.value)
                          }
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 focus:outline-none"
                        >
                          {UOM_OPTIONS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* BOM */}
                      <td className="px-2 py-2 bg-blue-50/20 dark:bg-blue-950/10">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={row.bom}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("product", row.id, "bom", parseFloat(e.target.value) || 0)
                          }
                          className="w-full text-xs font-bold px-2 py-1.5 border border-blue-200 dark:border-blue-900 rounded-lg bg-white dark:bg-gray-800 text-blue-950 dark:text-blue-100 text-right focus:outline-none"
                        />
                      </td>

                      {/* Calculated QTY */}
                      <td className="px-3 py-2 font-mono font-bold text-gray-800 dark:text-gray-200 text-right bg-blue-50/20 dark:bg-blue-950/10">
                        {row.qty.toLocaleString()}
                      </td>

                      {/* Unit Rate */}
                      <td className="px-2 py-2 bg-blue-50/20 dark:bg-blue-950/10">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.unit_rate === 0 || !row.unit_rate ? "" : row.unit_rate}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "product",
                              row.id,
                              "unit_rate",
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0
                            )
                          }
                          placeholder=""
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-blue-200 dark:border-blue-900 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-right focus:outline-none"
                        />
                      </td>

                      {/* Total Rate */}
                      <td className="px-3 py-2 font-mono font-black text-indigo-700 dark:text-indigo-300 text-right bg-blue-50/20 dark:bg-blue-950/10">
                        {row.total_rate > 0 ? formatINR(row.total_rate) : ""}
                      </td>

                      {/* Component GST % */}
                      <td className="px-2 py-2 bg-blue-50/20 dark:bg-blue-950/10 border-r border-gray-200 dark:border-gray-800">
                        <select
                          value={row.component_gst_pct ? String(row.component_gst_pct) : ""}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "product",
                              row.id,
                              "component_gst_pct",
                              e.target.value === "" ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full text-xs font-medium px-2 py-1.5 border border-blue-200 dark:border-blue-900 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-right focus:outline-none"
                        >
                          <option value="">—</option>
                          {GST_RATE_OPTIONS.map((g) => (
                            <option key={g} value={String(g)}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Per Unit Shipping */}
                      <td className="px-2 py-2 bg-amber-50/20 dark:bg-amber-950/10">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.shipping_unit_rate === 0 || !row.shipping_unit_rate ? "" : row.shipping_unit_rate}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "product",
                              row.id,
                              "shipping_unit_rate",
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0
                            )
                          }
                          placeholder=""
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-amber-200 dark:border-amber-900 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-right focus:outline-none"
                        />
                      </td>

                      {/* Total Shipping */}
                      <td className="px-3 py-2 font-mono font-bold text-amber-800 dark:text-amber-300 text-right bg-amber-50/20 dark:bg-amber-950/10">
                        {row.shipping_total > 0 ? formatINR(row.shipping_total) : ""}
                      </td>

                      {/* Shipping GST % */}
                      <td className="px-2 py-2 bg-amber-50/20 dark:bg-amber-950/10 border-r border-gray-200 dark:border-gray-800">
                        <select
                          value={row.shipping_gst_pct ? String(row.shipping_gst_pct) : ""}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "product",
                              row.id,
                              "shipping_gst_pct",
                              e.target.value === "" ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full text-xs font-medium px-2 py-1.5 border border-amber-200 dark:border-amber-900 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-right focus:outline-none"
                        >
                          <option value="">—</option>
                          {GST_RATE_OPTIONS.map((g) => (
                            <option key={g} value={String(g)}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Unit Labor */}
                      <td className="px-2 py-2 bg-emerald-50/20 dark:bg-emerald-950/10">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.labor_unit_rate === 0 || !row.labor_unit_rate ? "" : row.labor_unit_rate}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "product",
                              row.id,
                              "labor_unit_rate",
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0
                            )
                          }
                          placeholder=""
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-emerald-200 dark:border-emerald-900 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-right focus:outline-none"
                        />
                      </td>

                      {/* Total Labor */}
                      <td className="px-3 py-2 font-mono font-bold text-emerald-800 dark:text-emerald-300 text-right bg-emerald-50/20 dark:bg-emerald-950/10">
                        {row.labor_total > 0 ? formatINR(row.labor_total) : ""}
                      </td>

                      {/* Labor GST % */}
                      <td className="px-2 py-2 bg-emerald-50/20 dark:bg-emerald-950/10 border-r border-gray-200 dark:border-gray-800">
                        <select
                          value={row.labor_gst_pct ? String(row.labor_gst_pct) : ""}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "product",
                              row.id,
                              "labor_gst_pct",
                              e.target.value === "" ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full text-xs font-medium px-2 py-1.5 border border-emerald-200 dark:border-emerald-900 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-right focus:outline-none"
                        >
                          <option value="">—</option>
                          {GST_RATE_OPTIONS.map((g) => (
                            <option key={g} value={String(g)}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Total Cost */}
                      <td className="px-3 py-2 font-mono font-bold text-gray-900 dark:text-white text-right bg-purple-50/20 dark:bg-purple-950/10">
                        {row.total_cost > 0 ? formatINR(row.total_cost) : ""}
                      </td>

                      {/* Total GST */}
                      <td className="px-3 py-2 font-mono font-bold text-purple-700 dark:text-purple-300 text-right bg-purple-50/20 dark:bg-purple-950/10">
                        {row.total_gst > 0 ? formatINR(row.total_gst) : ""}
                      </td>

                      {/* Total Inc GST */}
                      <td className="px-3 py-2 font-mono font-black text-purple-900 dark:text-purple-200 text-right bg-purple-50/20 dark:bg-purple-950/10">
                        {row.total_inc_gst > 0 ? formatINR(row.total_inc_gst) : ""}
                      </td>

                      {/* Per Unit COP & Unit Inc GST */}
                      <td className="px-3 py-2 font-mono text-right bg-purple-50/30 dark:bg-purple-950/20">
                        <div className="flex flex-col items-end">
                          <span className="font-black text-gray-900 dark:text-white text-xs">
                            {row.cop_per_unit > 0 ? formatINR(row.cop_per_unit) : "—"}
                          </span>
                          {row.cop_inc_gst_per_unit && row.cop_inc_gst_per_unit > 0 ? (
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              {formatINR(row.cop_inc_gst_per_unit)}{" "}
                              <span className="text-[8px] opacity-75">inc. GST</span>
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* Row Delete Button */}
                      <td className="px-2 py-2 text-center">
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRow("product", row.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors"
                            title="Remove row"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={20} className="px-4 py-8 text-center text-gray-400">
                      No product components added yet. Click{" "}
                      <span className="font-bold text-indigo-600">+ Add Component</span> to start.
                    </td>
                  </tr>
                )}
              </tbody>

              {/* Subtotal Row */}
              {productComponents.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-100 dark:bg-gray-800/80 font-black text-gray-900 dark:text-white text-xs border-t-2 border-gray-300 dark:border-gray-700">
                    <td colSpan={8} className="px-4 py-3 uppercase tracking-wider text-right">
                      Products Subtotal:
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-indigo-700 dark:text-indigo-300">
                      {formatINR(productSubtotals.total_rate)}
                    </td>
                    <td></td>
                    <td></td>
                    <td className="px-3 py-3 text-right font-mono text-amber-800 dark:text-amber-300">
                      {formatINR(productSubtotals.shipping_total)}
                    </td>
                    <td></td>
                    <td></td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-800 dark:text-emerald-300">
                      {formatINR(productSubtotals.labor_total)}
                    </td>
                    <td></td>
                    <td className="px-3 py-3 text-right font-mono">
                      {formatINR(productSubtotals.total_cost)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-purple-700 dark:text-purple-300">
                      {formatINR(productSubtotals.total_gst)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-purple-900 dark:text-purple-200">
                      {formatINR(productSubtotals.total_inc_gst)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      <div className="flex flex-col items-end">
                        <span className="text-gray-900 dark:text-white font-black text-xs" title="Products Unit Cost Excl. GST">
                          {formatINR(grandSummary.product.cop_per_unit)} <span className="text-[9px] font-normal text-gray-500">excl.</span>
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-black text-xs flex items-center gap-1 mt-0.5" title="Products Total Unit Cost Incl. GST">
                          {formatINR(grandSummary.product.cop_inc_gst_per_unit)}
                          <span className="text-[9px] uppercase px-1 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200">inc. GST</span>
                        </span>
                      </div>
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 3: PACKAGING COMPONENTS */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-gray-800 pb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-900/40 text-teal-600 flex items-center justify-center font-black text-sm">
              3
            </div>
            <div>
              <h4 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">
                Packaging Components (Boxes, Tags, Polybags, Stickers)
              </h4>
              <p className="text-[11px] text-gray-500">
                Primary and secondary packaging materials. Pre-populated standard items with customizable rates and BOM.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                refetchProducts();
                toast.success("SKU list refreshed!");
              }}
              title="Refresh SKU Master List"
              className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 px-3 py-2 rounded-xl text-xs font-semibold active:scale-95 transition-all border border-gray-200 dark:border-gray-700"
            >
              <RefreshCw size={13} className={isLoadingProducts ? "animate-spin" : ""} /> Refresh SKUs
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleAddPackagingComponent}
                className="flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-teal-500/20 active:scale-95 transition-all"
              >
                <Plus size={14} /> + Add Packaging Item
              </button>
            )}
          </div>
        </div>

        {/* Packaging Components Table */}
        <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-inner">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1500px]">
              {/* Multi-tier Grouped Header */}
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] uppercase font-black tracking-wider text-center">
                  <th colSpan={5} className="bg-gray-100/80 dark:bg-gray-800/80 text-gray-700 dark:text-gray-300 py-2 border-r border-gray-200 dark:border-gray-700">
                    Packaging Item & Specifications
                  </th>
                  <th colSpan={4} className="bg-blue-100/70 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 py-2 border-r border-blue-200 dark:border-blue-900">
                    Group 1: Material Rate & GST
                  </th>
                  <th colSpan={3} className="bg-amber-100/70 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 py-2 border-r border-amber-200 dark:border-amber-900">
                    Group 2: Shipping / Courier Charges
                  </th>
                  <th colSpan={3} className="bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 py-2 border-r border-emerald-200 dark:border-emerald-900">
                    Group 3: Labor Charges
                  </th>
                  <th colSpan={4} className="bg-purple-100/70 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 py-2">
                    Group 4: Total & Landed COP
                  </th>
                </tr>
                <tr className="bg-gray-50/90 dark:bg-gray-900 text-gray-600 dark:text-gray-400 text-[10px] uppercase font-bold tracking-wider border-b border-gray-200 dark:border-gray-800">
                  <th className="px-3 py-2.5 w-10 text-center">#</th>
                  <th className="px-3 py-2.5 min-w-[200px]">Packaging Item Name</th>
                  <th className="px-3 py-2.5 min-w-[190px]">SKU Code (From Master)</th>
                  <th className="px-3 py-2.5 min-w-[100px]">Type</th>
                  <th className="px-3 py-2.5 min-w-[80px]">UOM</th>
                  {/* Group 1 */}
                  <th className="px-3 py-2.5 min-w-[80px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">BOM Qty</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">Total QTY</th>
                  <th className="px-3 py-2.5 min-w-[95px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">Unit Rate (₹)</th>
                  <th className="px-3 py-2.5 min-w-[100px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300">Total Rate (₹)</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-blue-50/30 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 border-r border-gray-200 dark:border-gray-800">Comp GST%</th>
                  {/* Group 2 */}
                  <th className="px-3 py-2.5 min-w-[100px] bg-amber-50/30 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300">Per Unit Ship</th>
                  <th className="px-3 py-2.5 min-w-[100px] bg-amber-50/30 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300">Total Ship</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-amber-50/30 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300 border-r border-gray-200 dark:border-gray-800">Ship GST%</th>
                  {/* Group 3 */}
                  <th className="px-3 py-2.5 min-w-[100px] bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">Unit Labor</th>
                  <th className="px-3 py-2.5 min-w-[100px] bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">Total Labor</th>
                  <th className="px-3 py-2.5 min-w-[90px] bg-emerald-50/30 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 border-r border-gray-200 dark:border-gray-800">Labor GST%</th>
                  {/* Group 4 */}
                  <th className="px-3 py-2.5 min-w-[105px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300">Total Cost</th>
                  <th className="px-3 py-2.5 min-w-[95px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300">Total GST</th>
                  <th className="px-3 py-2.5 min-w-[110px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300">Total Inc GST</th>
                  <th className="px-3 py-2.5 min-w-[130px] bg-purple-50/30 dark:bg-purple-950/20 text-purple-700 dark:text-purple-300 text-right">Unit Cost (Excl. / Inc. GST)</th>
                  <th className="px-2 py-2.5 w-10 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {packagingComponents.length > 0 ? (
                  packagingComponents.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors"
                    >
                      <td className="px-3 py-2 text-center font-bold text-gray-400">
                        {idx + 1}
                      </td>

                      {/* Item Name */}
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={row.item_name}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("packaging", row.id, "item_name", e.target.value)
                          }
                          placeholder="e.g. Master Outer Box"
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                        />
                      </td>

                      {/* SKU Code Dropdown from Product Master */}
                      <td className="px-2 py-2">
                        <Combobox
                          options={productComboboxOptions}
                          value={row.sku_code}
                          onChange={(val) => handleSelectSku("packaging", row.id, val)}
                          placeholder="Select approved SKU..."
                          searchPlaceholder="Search packaging SKU..."
                          disabled={isReadOnly}
                          className="h-8 text-xs font-mono font-medium"
                        />
                      </td>

                      {/* Type */}
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={row.type}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("packaging", row.id, "type", e.target.value)
                          }
                          className="w-full text-xs px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none"
                        />
                      </td>

                      {/* UOM */}
                      <td className="px-2 py-2">
                        <select
                          value={row.uom}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("packaging", row.id, "uom", e.target.value)
                          }
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 focus:outline-none"
                        >
                          {UOM_OPTIONS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* BOM */}
                      <td className="px-2 py-2 bg-blue-50/20 dark:bg-blue-950/10">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={row.bom}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField("packaging", row.id, "bom", parseFloat(e.target.value) || 0)
                          }
                          className="w-full text-xs font-bold px-2 py-1.5 border border-blue-200 dark:border-blue-900 rounded-lg bg-white dark:bg-gray-800 text-blue-950 dark:text-blue-100 text-right focus:outline-none"
                        />
                      </td>

                      {/* Calculated QTY */}
                      <td className="px-3 py-2 font-mono font-bold text-gray-800 dark:text-gray-200 text-right bg-blue-50/20 dark:bg-blue-950/10">
                        {row.qty.toLocaleString()}
                      </td>

                      {/* Unit Rate */}
                      <td className="px-2 py-2 bg-blue-50/20 dark:bg-blue-950/10">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.unit_rate === 0 || !row.unit_rate ? "" : row.unit_rate}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "packaging",
                              row.id,
                              "unit_rate",
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0
                            )
                          }
                          placeholder=""
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-blue-200 dark:border-blue-900 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-right focus:outline-none"
                        />
                      </td>

                      {/* Total Rate */}
                      <td className="px-3 py-2 font-mono font-black text-indigo-700 dark:text-indigo-300 text-right bg-blue-50/20 dark:bg-blue-950/10">
                        {row.total_rate > 0 ? formatINR(row.total_rate) : ""}
                      </td>

                      {/* Component GST % */}
                      <td className="px-2 py-2 bg-blue-50/20 dark:bg-blue-950/10 border-r border-gray-200 dark:border-gray-800">
                        <select
                          value={row.component_gst_pct ? String(row.component_gst_pct) : ""}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "packaging",
                              row.id,
                              "component_gst_pct",
                              e.target.value === "" ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full text-xs font-medium px-2 py-1.5 border border-blue-200 dark:border-blue-900 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-right focus:outline-none"
                        >
                          <option value="">—</option>
                          {GST_RATE_OPTIONS.map((g) => (
                            <option key={g} value={String(g)}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Per Unit Shipping */}
                      <td className="px-2 py-2 bg-amber-50/20 dark:bg-amber-950/10">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.shipping_unit_rate === 0 || !row.shipping_unit_rate ? "" : row.shipping_unit_rate}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "packaging",
                              row.id,
                              "shipping_unit_rate",
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0
                            )
                          }
                          placeholder=""
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-amber-200 dark:border-amber-900 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-right focus:outline-none"
                        />
                      </td>

                      {/* Total Shipping */}
                      <td className="px-3 py-2 font-mono font-bold text-amber-800 dark:text-amber-300 text-right bg-amber-50/20 dark:bg-amber-950/10">
                        {row.shipping_total > 0 ? formatINR(row.shipping_total) : ""}
                      </td>

                      {/* Shipping GST % */}
                      <td className="px-2 py-2 bg-amber-50/20 dark:bg-amber-950/10 border-r border-gray-200 dark:border-gray-800">
                        <select
                          value={row.shipping_gst_pct ? String(row.shipping_gst_pct) : ""}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "packaging",
                              row.id,
                              "shipping_gst_pct",
                              e.target.value === "" ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full text-xs font-medium px-2 py-1.5 border border-amber-200 dark:border-amber-900 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-right focus:outline-none"
                        >
                          <option value="">—</option>
                          {GST_RATE_OPTIONS.map((g) => (
                            <option key={g} value={String(g)}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Unit Labor */}
                      <td className="px-2 py-2 bg-emerald-50/20 dark:bg-emerald-950/10">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.labor_unit_rate === 0 || !row.labor_unit_rate ? "" : row.labor_unit_rate}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "packaging",
                              row.id,
                              "labor_unit_rate",
                              e.target.value === "" ? 0 : parseFloat(e.target.value) || 0
                            )
                          }
                          placeholder=""
                          className="w-full text-xs font-semibold px-2 py-1.5 border border-emerald-200 dark:border-emerald-900 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-right focus:outline-none"
                        />
                      </td>

                      {/* Total Labor */}
                      <td className="px-3 py-2 font-mono font-bold text-emerald-800 dark:text-emerald-300 text-right bg-emerald-50/20 dark:bg-emerald-950/10">
                        {row.labor_total > 0 ? formatINR(row.labor_total) : ""}
                      </td>

                      {/* Labor GST % */}
                      <td className="px-2 py-2 bg-emerald-50/20 dark:bg-emerald-950/10 border-r border-gray-200 dark:border-gray-800">
                        <select
                          value={row.labor_gst_pct ? String(row.labor_gst_pct) : ""}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateRowField(
                              "packaging",
                              row.id,
                              "labor_gst_pct",
                              e.target.value === "" ? 0 : Number(e.target.value)
                            )
                          }
                          className="w-full text-xs font-medium px-2 py-1.5 border border-emerald-200 dark:border-emerald-900 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-right focus:outline-none"
                        >
                          <option value="">—</option>
                          {GST_RATE_OPTIONS.map((g) => (
                            <option key={g} value={String(g)}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Total Cost */}
                      <td className="px-3 py-2 font-mono font-bold text-gray-900 dark:text-white text-right bg-purple-50/20 dark:bg-purple-950/10">
                        {row.total_cost > 0 ? formatINR(row.total_cost) : ""}
                      </td>

                      {/* Total GST */}
                      <td className="px-3 py-2 font-mono font-bold text-purple-700 dark:text-purple-300 text-right bg-purple-50/20 dark:bg-purple-950/10">
                        {row.total_gst > 0 ? formatINR(row.total_gst) : ""}
                      </td>

                      {/* Total Inc GST */}
                      <td className="px-3 py-2 font-mono font-black text-purple-900 dark:text-purple-200 text-right bg-purple-50/20 dark:bg-purple-950/10">
                        {row.total_inc_gst > 0 ? formatINR(row.total_inc_gst) : ""}
                      </td>

                      {/* Per Unit COP & Unit Inc GST */}
                      <td className="px-3 py-2 font-mono text-right bg-purple-50/30 dark:bg-purple-950/20">
                        <div className="flex flex-col items-end">
                          <span className="font-black text-gray-900 dark:text-white text-xs">
                            {row.cop_per_unit > 0 ? formatINR(row.cop_per_unit) : "—"}
                          </span>
                          {row.cop_inc_gst_per_unit && row.cop_inc_gst_per_unit > 0 ? (
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              {formatINR(row.cop_inc_gst_per_unit)}{" "}
                              <span className="text-[8px] opacity-75">inc. GST</span>
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* Row Delete Button */}
                      <td className="px-2 py-2 text-center">
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRow("packaging", row.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors"
                            title="Remove row"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={20} className="px-4 py-8 text-center text-gray-400">
                      No packaging items added yet. Click{" "}
                      <span className="font-bold text-teal-600">+ Add Packaging Item</span> to start.
                    </td>
                  </tr>
                )}
              </tbody>

              {/* Subtotal Row */}
              {packagingComponents.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-100 dark:bg-gray-800/80 font-black text-gray-900 dark:text-white text-xs border-t-2 border-gray-300 dark:border-gray-700">
                    <td colSpan={8} className="px-4 py-3 uppercase tracking-wider text-right">
                      Packaging Subtotal:
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-indigo-700 dark:text-indigo-300">
                      {formatINR(packagingSubtotals.total_rate)}
                    </td>
                    <td></td>
                    <td></td>
                    <td className="px-3 py-3 text-right font-mono text-amber-800 dark:text-amber-300">
                      {formatINR(packagingSubtotals.shipping_total)}
                    </td>
                    <td></td>
                    <td></td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-800 dark:text-emerald-300">
                      {formatINR(packagingSubtotals.labor_total)}
                    </td>
                    <td></td>
                    <td className="px-3 py-3 text-right font-mono">
                      {formatINR(packagingSubtotals.total_cost)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-purple-700 dark:text-purple-300">
                      {formatINR(packagingSubtotals.total_gst)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-purple-900 dark:text-purple-200">
                      {formatINR(packagingSubtotals.total_inc_gst)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      <div className="flex flex-col items-end">
                        <span className="text-gray-900 dark:text-white font-black text-xs" title="Packaging Unit Cost Excl. GST">
                          {formatINR(grandSummary.packaging.cop_per_unit)} <span className="text-[9px] font-normal text-gray-500">excl.</span>
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-black text-xs flex items-center gap-1 mt-0.5" title="Packaging Total Unit Cost Incl. GST">
                          {formatINR(grandSummary.packaging.cop_inc_gst_per_unit)}
                          <span className="text-[9px] uppercase px-1 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200">inc. GST</span>
                        </span>
                      </div>
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 4: GRAND SUMMARY & COP ANALYSIS */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
          <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/40 text-purple-600 flex items-center justify-center font-black text-sm">
            4
          </div>
          <div>
            <h4 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <TrendingUp size={16} className="text-purple-600" />
              Final Landed Cost of Production (COP) Analysis
            </h4>
            <p className="text-[11px] text-gray-500">
              Aggregated financial summary comparing product raw materials and packaging costs against the launch MOQ of {launchMoq.toLocaleString()} units.
            </p>
          </div>
        </div>

        {/* 4 Highlight Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border-2 border-purple-300 dark:border-purple-800 bg-gradient-to-br from-purple-50 to-indigo-50/50 dark:from-purple-950/30 dark:to-indigo-950/20 shadow-sm">
            <span className="text-[10px] uppercase font-black tracking-wider text-purple-700 dark:text-purple-300 block">
              ⭐ Landed COP / Unit (Excl. GST)
            </span>
            <span className="text-2xl font-black text-purple-900 dark:text-purple-100 mt-1 block">
              {formatINR(grandSummary.grand.cop_per_unit)}
            </span>
            <span className="text-[10px] text-purple-600/80 dark:text-purple-400 block mt-1">
              Final manufacturing cost per unit
            </span>
          </div>

          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/40">
            <span className="text-[10px] uppercase font-bold text-gray-500 block">
              Landed / Unit (Incl. GST)
            </span>
            <span className="text-2xl font-black text-gray-900 dark:text-white mt-1 block">
              {formatINR(grandSummary.grand.cop_inc_gst_per_unit)}
            </span>
            <span className="text-[10px] text-gray-400 block mt-1">
              Inc. all taxes per unit
            </span>
          </div>

          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/40">
            <span className="text-[10px] uppercase font-bold text-gray-500 block">
              Total Batch Cost (Excl. GST)
            </span>
            <span className="text-2xl font-black text-gray-900 dark:text-white mt-1 block">
              {formatINR(grandSummary.grand.total_cost)}
            </span>
            <span className="text-[10px] text-gray-400 block mt-1">
              For {launchMoq.toLocaleString()} batch units
            </span>
          </div>

          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/40">
            <span className="text-[10px] uppercase font-bold text-purple-600 block">
              Total GST Amount
            </span>
            <span className="text-2xl font-black text-purple-600 mt-1 block">
              {formatINR(grandSummary.grand.total_gst)}
            </span>
            <span className="text-[10px] text-gray-400 block mt-1">
              Total Inc. GST: {formatINR(grandSummary.grand.total_inc_gst)}
            </span>
          </div>
        </div>

        {/* Detailed Breakdown Comparison Table */}
        <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 uppercase font-black text-[10px] tracking-wider border-b border-gray-200 dark:border-gray-700">
                <th className="px-4 py-3">Cost Component Section</th>
                <th className="px-4 py-3 text-right">Material Rate</th>
                <th className="px-4 py-3 text-right">Shipping Charges</th>
                <th className="px-4 py-3 text-right">Labor Charges</th>
                <th className="px-4 py-3 text-right">Total Net Cost</th>
                <th className="px-4 py-3 text-right">Total GST</th>
                <th className="px-4 py-3 text-right">Total Inc. GST</th>
                <th className="px-4 py-3 text-right font-black text-purple-700 dark:text-purple-300">
                  Landed COP / Unit
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800 font-semibold">
              <tr className="hover:bg-gray-50/50 dark:hover:bg-gray-800/20">
                <td className="px-4 py-3 flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-400">
                  <div className="w-2.5 h-2.5 rounded-full bg-indigo-500"></div>
                  Products Components Total
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.product.total_rate)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.product.shipping_total)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.product.labor_total)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-bold text-gray-900 dark:text-white">
                  {formatINR(grandSummary.product.total_cost)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-purple-600">
                  {formatINR(grandSummary.product.total_gst)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.product.total_inc_gst)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-black text-indigo-600">
                  {formatINR(grandSummary.product.cop_per_unit)}
                </td>
              </tr>

              <tr className="hover:bg-gray-50/50 dark:hover:bg-gray-800/20">
                <td className="px-4 py-3 flex items-center gap-2 font-bold text-teal-700 dark:text-teal-400">
                  <div className="w-2.5 h-2.5 rounded-full bg-teal-500"></div>
                  Packaging Components Total
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.packaging.total_rate)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.packaging.shipping_total)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.packaging.labor_total)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-bold text-gray-900 dark:text-white">
                  {formatINR(grandSummary.packaging.total_cost)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-purple-600">
                  {formatINR(grandSummary.packaging.total_gst)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {formatINR(grandSummary.packaging.total_inc_gst)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-black text-teal-600">
                  {formatINR(grandSummary.packaging.cop_per_unit)}
                </td>
              </tr>
            </tbody>

            <tfoot>
              <tr className="bg-purple-100/70 dark:bg-purple-950/60 font-black text-gray-900 dark:text-white text-xs border-t-2 border-purple-300 dark:border-purple-800">
                <td className="px-4 py-3.5 uppercase tracking-wider text-purple-950 dark:text-purple-200">
                  Grand Total Cost:
                </td>
                <td className="px-4 py-3.5 text-right font-mono">
                  {formatINR(grandSummary.grand.total_rate)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono">
                  {formatINR(grandSummary.grand.shipping_total)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono">
                  {formatINR(grandSummary.grand.labor_total)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-sm">
                  {formatINR(grandSummary.grand.total_cost)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-purple-700 dark:text-purple-300">
                  {formatINR(grandSummary.grand.total_gst)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-sm">
                  {formatINR(grandSummary.grand.total_inc_gst)}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-sm text-purple-700 dark:text-purple-300">
                  {formatINR(grandSummary.grand.cop_per_unit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Bottom Actions */}
        {!isReadOnly && (
          <div className="flex items-center justify-between pt-4 border-t border-gray-100 dark:border-gray-800">
            <p className="text-xs text-gray-400">
              💡 Tip: Click "Save Costing" to persist all component rows, MOQ, and financial calculations to the NPD Ticket.
            </p>

            <button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-purple-500/25 active:scale-95 transition-all disabled:opacity-50"
            >
              <Save size={16} />
              {saveMutation.isPending ? "Saving Costing..." : "Save Costing & BOM"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
