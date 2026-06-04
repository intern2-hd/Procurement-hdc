"use client";

import { useEffect, useState } from "react";
import {
  Loader2,
  ClipboardCheck,
  Plus,
  Trash2,
  AlertTriangle,
  History,
  Layers,
  Package
} from "lucide-react";

import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProductionQcTab({ planId }) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [qcData, setQcData] = useState(null);
  const [dailyPlanName, setDailyPlanName] = useState("");
  const [batchItems, setBatchItems] = useState([]);

  useEffect(() => {
    if (planId) {
      loadData();
    }
  }, [planId]);

  const loadData = async () => {
    try {
      setLoading(true);
      const response = await ManufacturingPlanService.getProductionQcDetails(planId);
      setQcData(response);
    } catch (err) {
      console.error("Failed to load QC breakdown data:", err);
    } finally {
      setLoading(false);
    }
  };

  const addFinishedGood = (dispatch, sku) => {
    // Prevent duplicating the exact same active edit link node row item
    const exists = batchItems.some(
      (item) => item.manifest_id === sku.manifest_id && item.type === "finished_good"
    );
    if (exists) return;

    setBatchItems((prev) => [
      ...prev,
      {
        type: "finished_good",
        dispatch_id: dispatch.dispatch_id,
        manifest_id: sku.manifest_id,
        product_id: sku.sku_id,
        component_id: null,
        sku_code: sku.sku_code,
        product_name: sku.product_name,
        failed_qty: "",
        reason: "",
        action_required: "rework",
      },
    ]);
  };

  const addBomMaterial = (dispatch, sku, material) => {
    const exists = batchItems.some(
      (item) => item.manifest_id === sku.manifest_id && item.component_id === material.component_id
    );
    if (exists) return;

    setBatchItems((prev) => [
      ...prev,
      {
        type: "component",
        dispatch_id: dispatch.dispatch_id,
        manifest_id: sku.manifest_id,
        product_id: sku.sku_id,
        component_id: material.component_id,
        sku_code: material.sku,
        product_name: material.name,
        failed_qty: "",
        reason: "",
        action_required: "rework",
      },
    ]);
  };

  const updateItem = (index, field, value) => {
    setBatchItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  const removeItem = (index) => {
    setBatchItems((prev) => prev.filter((_, i) => i !== index));
  };

  const submitQc = async () => {
    if (batchItems.some((item) => !item.failed_qty || Number(item.failed_qty) <= 0)) {
      alert("Please ensure all items have a valid failed quantity greater than 0.");
      return;
    }

    try {
      setSubmitting(true);

      const payload = {
        plan_id: Number(planId),
        daily_plan_name: dailyPlanName.trim() || "QC Evaluation Batch",
        dispatch_items: [], // Populated if your flow triggers fresh dispatch targets from this panel
        qc_items: batchItems.map((item) => ({
          sku_id: item.product_id,
          product_id: item.product_id,
          component_id: item.component_id,
          failure_type: item.type,
          failed_qty: Number(item.failed_qty),
          reason: item.reason || "Unspecified defect trace",
          action_required: item.action_required,
          dispatch_id: item.dispatch_id,
          manifest_id: item.manifest_id
        })),
      };

      await ManufacturingPlanService.CreateProductionQc(payload);
      
      setBatchItems([]);
      setDailyPlanName("");
      await loadData();
    } catch (err) {
      console.error("Error committing integrated production QC batch:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadgeVariant = (status) => {
    const s = status?.toLowerCase();
    if (s === "completed" || s === "accept") return "bg-green-100 text-green-800 border-green-200 hover:bg-green-100";
    if (s === "rework_created" || s === "rework") return "bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100";
    if (s === "scrapped" || s === "scrap") return "bg-rose-100 text-rose-800 border-rose-200 hover:bg-rose-100";
    return "bg-blue-100 text-blue-800 border-blue-200 hover:bg-blue-100";
  };

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center py-24 space-y-4">
        <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
        <p className="text-sm text-slate-500 font-medium animate-pulse">Loading manufacturing runs...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER SECTION */}
      <Card className="border-slate-200/80 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-xl font-bold tracking-tight">
              <ClipboardCheck className="h-5 w-5 text-indigo-600" />
              Production Quality Control Desk
            </CardTitle>
            <p className="text-sm text-slate-500">
              Active Run Profile: <span className="font-semibold text-slate-700">{qcData?.plan_name || `Plan #${planId}`}</span>
            </p>
          </div>
          <Badge variant="outline" className="px-3 py-1 font-mono text-xs bg-slate-50">
            PLAN-ID: {planId}
          </Badge>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: DISPATCH EXPLORER */}
        <div className="col-span-7 space-y-5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">Active Dispatches</h3>
            <Badge variant="secondary" className="font-normal">{qcData?.dispatches?.length || 0} Batches Available</Badge>
          </div>

          {qcData?.dispatches?.map((dispatch) => (
            <Card key={dispatch.dispatch_id} className="border-slate-200 shadow-sm overflow-hidden">
              <CardHeader className="bg-slate-50/70 border-b border-slate-100 py-3.5 px-4">
                <div className="flex justify-between items-center">
                  <div className="space-y-0.5">
                    <CardTitle className="text-sm font-mono font-bold text-slate-900">
                      {dispatch.dispatch_no || `DISP-${dispatch.dispatch_id}`}
                    </CardTitle>
                    <p className="text-xs text-slate-500 font-medium">
                      {dispatch.daily_plan_name || "Daily Production Run"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {dispatch.batch_type === "rework" && (
                      <Badge variant="destructive" className="text-[10px] uppercase tracking-wide">Rework Batch</Badge>
                    )}
                    <Badge className="bg-slate-800 text-white text-[11px] capitalize">{dispatch.status}</Badge>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 space-y-4">
                {dispatch.skus?.map((sku) => (
                  <div key={sku.manifest_id} className="border border-slate-200/80 rounded-xl p-4 bg-white space-y-4">
                    {/* Finished Good SKU Line */}
                    <div className="flex justify-between items-start bg-slate-50/40 p-2.5 rounded-lg border border-dashed border-slate-200">
                      <div className="flex items-start gap-2.5">
                        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg mt-0.5">
                          <Package className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{sku.sku_code}</div>
                          <div className="text-xs text-slate-500 line-clamp-1">{sku.product_name}</div>
                          <div className="flex gap-4 mt-1.5 text-xs font-medium text-slate-600">
                            <span>Planned: <strong className="text-slate-900">{sku.planned_qty}</strong></span>
                            <span>Produced: <strong className="text-indigo-600">{sku.produced_qty || 0}</strong></span>
                          </div>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="subtle"
                        className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium border border-indigo-100 text-xs"
                        onClick={() => addFinishedGood(dispatch, sku)}
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        Add FG QC
                      </Button>
                    </div>

                    {/* BOM Components Sub-grid */}
                    <div className="pl-2 space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Layers className="h-3 w-3" />
                        BOM Component Inputs
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        {sku.bom_materials?.map((material) => (
                          <div
                            key={material.component_id}
                            className="border border-slate-100 rounded-lg p-2.5 flex justify-between items-center bg-slate-50/20 hover:bg-slate-50 transition-colors"
                          >
                            <div className="space-y-0.5">
                              <div className="text-xs font-semibold text-slate-800">{material.sku}</div>
                              <div className="text-[11px] text-slate-500">{material.name}</div>
                            </div>

                            <Button
                              size="xs"
                              variant="outline"
                              className="h-7 text-[11px] px-2.5 border-slate-200 hover:bg-slate-100 text-slate-700"
                              onClick={() => addBomMaterial(dispatch, sku, material)}
                            >
                              <Plus className="h-3 w-3 mr-1 text-slate-500" />
                              Add QC
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* DYNAMIC QC HISTORY SECTION */}
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="text-xs font-bold text-slate-500 flex items-center gap-1">
                        <History className="h-3.5 w-3.5 text-slate-400" />
                        Inspection Log History
                      </div>
                      
                      {!sku.qc_records || sku.qc_records.length === 0 ? (
                        <div className="text-[11px] text-slate-400 italic pl-1">No execution history recorded for this manifest.</div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 max-h-44 overflow-y-auto pr-1">
                          {sku.qc_records.map((record) => (
                            <div key={record.qc_line_id} className="text-xs border border-slate-100 bg-slate-50/50 p-2.5 rounded-lg flex flex-col space-y-1.5">
                              <div className="flex justify-between items-center">
                                <span className="font-mono font-bold text-slate-700">{record.qc_no || `QC-#${record.qc_line_id}`}</span>
                                <Badge className={`${getStatusBadgeVariant(record.status)} text-[10px] py-0 px-1.5 border font-medium uppercase tracking-wide`}>
                                  {record.status}
                                </Badge>
                              </div>
                              
                              <div className="text-[11px] text-slate-700 bg-white px-2 py-1 rounded border border-slate-100/80 leading-tight">
                                <span className="font-bold text-indigo-600">{record.sku_code}</span> - <span className="text-slate-600">{record.product_name}</span>
                              </div>
                              
                              <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-600">
                                <div>Target: <span className="font-medium text-slate-900 capitalize">{record.failure_type}</span></div>
                                <div>Defects: <span className="font-semibold text-red-600">{record.failed_qty} pcs</span></div>
                                <div>Routing: <span className="font-medium text-slate-900 capitalize">{record.action_required}</span></div>
                              </div>

                              {record.reason && (
                                <div className="text-[11px] text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-100 flex items-start gap-1">
                                  <AlertTriangle className="h-3 w-3 text-amber-500 shrink-0 mt-0.5" />
                                  <span className="line-clamp-1 italic">"{record.reason}"</span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* RIGHT COLUMN: REALTIME QC TRANSACT BUILDER */}
        <div className="col-span-5">
          <Card className="sticky top-4 border-slate-200 shadow-md">
            <CardHeader className="border-b border-slate-100 bg-slate-50/50 py-4">
              <CardTitle className="text-base font-bold text-slate-900">
                QC Batch Transact Builder
              </CardTitle>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {batchItems.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold tracking-wide uppercase text-slate-500">QC Activity Label / Target</label>
                  <Input
                    placeholder="e.g., Damaged Components - Batch A"
                    value={dailyPlanName}
                    onChange={(e) => setDailyPlanName(e.target.value)}
                    className="h-9"
                  />
                </div>
              )}

              {batchItems.length === 0 ? (
                <div className="text-center py-14 border border-dashed border-slate-200 rounded-xl bg-slate-50/30">
                  <ClipboardCheck className="h-8 w-8 mx-auto text-slate-300 stroke-[1.5] mb-2" />
                  <p className="text-sm font-medium text-slate-400">No parameters staged</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-[220px] mx-auto">
                    Click "Add FG QC" or component tags on active dispatches to seed evaluation parameters.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
                    {batchItems.map((item, index) => (
                      <div
                        key={index}
                        className="border border-slate-200 rounded-xl p-3.5 bg-white space-y-3 relative shadow-sm"
                      >
                        <div className="flex justify-between items-start">
                          <div className="space-y-1">
                            <Badge 
                              variant="outline" 
                              className={item.type === "finished_good" 
                                ? "bg-indigo-50 text-indigo-700 border-indigo-100 text-[10px] uppercase tracking-wider font-bold" 
                                : "bg-amber-50 text-amber-700 border-amber-100 text-[10px] uppercase tracking-wider font-bold"
                              }
                            >
                              {item.type === "finished_good" ? "Finished Good SKU" : "BOM Component Input"}
                            </Badge>
                            <div className="font-bold text-slate-900 text-sm leading-tight">{item.sku_code}</div>
                            <div className="text-xs text-slate-500 line-clamp-1">{item.product_name}</div>
                          </div>

                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:bg-rose-50 hover:text-rose-600 text-slate-400 transition-colors"
                            onClick={() => removeItem(index)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 gap-2 pt-1">
                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-slate-500">Failed Volume</span>
                            <Input
                              type="number"
                              min="0.01"
                              step="any"
                              placeholder="0.00"
                              value={item.failed_qty}
                              onChange={(e) => updateItem(index, "failed_qty", e.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-slate-500">Observation Notes / Reason</span>
                            <Input
                              placeholder="Describe structural fault context..."
                              value={item.reason}
                              onChange={(e) => updateItem(index, "reason", e.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-slate-500">Post-Inspection Disposition</span>
                            <select
                              className="w-full border border-slate-200 rounded-md h-8 px-2.5 text-xs bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              value={item.action_required}
                              onChange={(e) => updateItem(index, "action_required", e.target.value)}
                            >
                              <option value="rework">Rework (Trigger Secondary Run)</option>
                              <option value="scrap">Scrap (Write-off Inventory Loss)</option>
                              <option value="accept">Accept (Force Release Clearance)</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <Button
                    className="w-full bg-slate-900 text-white hover:bg-slate-800 font-medium py-2 shadow transition-all flex justify-center items-center h-10"
                    onClick={submitQc}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        Saving QC Logs...
                      </>
                    ) : (
                      "Submit Unified QC Batch"
                    )}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}