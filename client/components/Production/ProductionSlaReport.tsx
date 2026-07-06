import React, { useState } from "react";
import { ProductionSlaReportResponse, ProductionSlaSkuDetailsResponse } from "@/middleware/services/worker-tasks/productionSlaService";
import { 
  Package, 
  Clock, 
  CheckCircle2, 
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Layers,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";

export default function ProductionSlaReport({ 
  data,
  skuData,
  onPageChange,
  isSkuLoading
}: { 
  data: ProductionSlaReportResponse;
  skuData: ProductionSlaSkuDetailsResponse | null;
  onPageChange: (page: number) => void;
  isSkuLoading: boolean;
}) {
  const [expandedSkus, setExpandedSkus] = useState<boolean>(false);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* SECTION 1: SUMMARY CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <SummaryCard 
          title="Total SKUs" 
          value={data.summary.total_skus} 
          subtitle={`${data.summary.total_qty} Total Units`}
          icon={<Package className="h-6 w-6 text-blue-600 dark:text-blue-400" />}
          gradient="from-blue-50 to-blue-100 dark:from-blue-500/20 dark:to-blue-900/20"
          border="border-blue-200 dark:border-blue-500/30"
          textClass="text-blue-900 dark:text-white"
          subClass="text-blue-700 dark:text-gray-400"
          iconBg="bg-blue-200/50 dark:bg-gray-950/50"
        />
        <SummaryCard 
          title="Avg Completion SLA" 
          value={`${data.sla_pipeline.avg_rm_to_vinculum_hours}h`}
          subtitle="RM Issue to Vinculum"
          icon={<Clock className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />}
          gradient="from-yellow-50 to-yellow-100 dark:from-yellow-500/20 dark:to-yellow-900/20"
          border="border-yellow-200 dark:border-yellow-500/30"
          textClass="text-yellow-900 dark:text-white"
          subClass="text-yellow-700 dark:text-gray-400"
          iconBg="bg-yellow-200/50 dark:bg-gray-950/50"
        />
        <SummaryCard 
          title="BOM Excess SKUs" 
          value={data.bom_variance.positive_variance.count} 
          subtitle={`Avg +${data.bom_variance.positive_variance.avg_pct}% Variance`}
          icon={<TrendingUp className="h-6 w-6 text-red-600 dark:text-red-400" />}
          gradient="from-red-50 to-red-100 dark:from-red-500/20 dark:to-red-900/20"
          border="border-red-200 dark:border-red-500/30"
          textClass="text-red-900 dark:text-white"
          subClass="text-red-700 dark:text-gray-400"
          iconBg="bg-red-200/50 dark:bg-gray-950/50"
        />
        <SummaryCard 
          title="BOM Savings SKUs" 
          value={data.bom_variance.negative_variance.count} 
          subtitle={`Avg ${data.bom_variance.negative_variance.avg_pct}% Variance`}
          icon={<TrendingDown className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />}
          gradient="from-emerald-50 to-emerald-100 dark:from-emerald-500/20 dark:to-emerald-900/20"
          border="border-emerald-200 dark:border-emerald-500/30"
          textClass="text-emerald-900 dark:text-white"
          subClass="text-emerald-700 dark:text-gray-400"
          iconBg="bg-emerald-200/50 dark:bg-gray-950/50"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        
        {/* SECTION 2: DEPARTMENT TIME */}
        <div className="bg-white/80 dark:bg-gray-900/40 border border-slate-200 dark:border-gray-800 rounded-3xl p-6 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-500/20 rounded-lg">
              <Layers className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Avg Production Time by Department</h2>
          </div>
          
          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-gray-800 bg-white dark:bg-gray-950/50">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 dark:bg-gray-900 border-b border-slate-200 dark:border-gray-800 text-slate-600 dark:text-gray-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Department</th>
                  <th className="px-4 py-3 font-semibold text-right">WORKED SKUs</th>
                  <th className="px-4 py-3 font-semibold text-right">Avg Time / Unit</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-gray-800/50">
                {data.department_time.map((dept, i) => {
                  const isOverall = dept.department === 'OVERALL';
                  return (
                    <tr 
                      key={i} 
                      className={cn(
                        "transition-colors hover:bg-slate-50 dark:hover:bg-gray-800/30",
                        isOverall ? "bg-indigo-50 dark:bg-indigo-950/30 font-bold border-t-2 border-indigo-200 dark:border-indigo-500/30" : ""
                      )}
                    >
                      <td className={cn("px-4 py-4", isOverall ? "text-indigo-600 dark:text-indigo-400" : "text-slate-800 dark:text-gray-200")}>
                        {dept.department}
                      </td>
                      <td className="px-4 py-4 text-right text-slate-700 dark:text-gray-300">{dept.skus_count}</td>
                      <td className="px-4 py-4 text-right text-slate-700 dark:text-gray-300">{dept.avg_time_per_unit}</td>
                      <td className="px-4 py-4 text-right text-slate-700 dark:text-gray-300">{dept.total_dept_hours.toFixed(1)}h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* SECTION 3: BOM VARIANCE OVERVIEW */}
        <div className="bg-white/80 dark:bg-gray-900/40 border border-slate-200 dark:border-gray-800 rounded-3xl p-6 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-500/20 rounded-lg">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">BOM vs Actual Consumption</h2>
            </div>
            <span className="text-sm font-medium px-3 py-1 bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300 rounded-full">
              {data.bom_variance.skus_with_bom} SKUs w/ BOM Data
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <VarianceBucket 
              label="Excess RM (+)"
              count={data.bom_variance.positive_variance.count}
              avgPct={`+${data.bom_variance.positive_variance.avg_pct}%`}
              colorClass="text-red-600 dark:text-red-400"
              bgClass="bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20"
              badgeClass="bg-red-100 dark:bg-black/30"
            />
            <VarianceBucket 
              label="Savings RM (-)"
              count={data.bom_variance.negative_variance.count}
              avgPct={`${data.bom_variance.negative_variance.avg_pct}%`}
              colorClass="text-emerald-600 dark:text-emerald-400"
              bgClass="bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20"
              badgeClass="bg-emerald-100 dark:bg-black/30"
            />
            <VarianceBucket 
              label="Perfect Match"
              count={data.bom_variance.perfect_match}
              avgPct="0%"
              colorClass="text-blue-600 dark:text-blue-400"
              bgClass="bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20"
              badgeClass="bg-blue-100 dark:bg-black/30"
            />
          </div>

          {data.bom_variance.skus_without_bom > 0 && (
            <div className="mt-6 flex items-start gap-3 p-4 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-500/30 text-orange-800 dark:text-orange-200">
              <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5" />
              <p className="text-sm">
                <strong className="font-semibold">{data.bom_variance.skus_without_bom} SKUs</strong> were excluded from variance analysis because they do not have BOM data configured.
              </p>
            </div>
          )}
        </div>

      </div>

      {/* SECTION 4: SKU DETAIL TABLE */}
      <div className="bg-white/80 dark:bg-gray-900/40 border border-slate-200 dark:border-gray-800 rounded-3xl p-6 backdrop-blur-xl shadow-sm dark:shadow-none">
        <button 
          onClick={() => setExpandedSkus(!expandedSkus)}
          className="flex items-center justify-between w-full group"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-pink-100 dark:bg-pink-500/20 rounded-lg group-hover:bg-pink-200 dark:group-hover:bg-pink-500/30 transition-colors">
              <Package className="h-5 w-5 text-pink-600 dark:text-pink-400" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white group-hover:text-pink-600 dark:group-hover:text-pink-100 transition-colors">Per-SKU Detailed Breakdown</h2>
          </div>
          <div className="text-slate-500 dark:text-gray-400 bg-slate-100 dark:bg-gray-800/50 p-2 rounded-full">
            {expandedSkus ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
          </div>
        </button>

        {expandedSkus && (
          <>
            <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 dark:border-gray-800 bg-white dark:bg-gray-950/50">
              <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-slate-100 dark:bg-gray-900 border-b border-slate-200 dark:border-gray-800 text-slate-600 dark:text-gray-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">SKU / Product</th>
                  <th className="px-4 py-3 font-semibold">Ticket</th>
                  <th className="px-4 py-3 font-semibold text-right">Qty</th>
                  <th className="px-4 py-3 font-semibold text-right">Avg Time/Unit</th>
                  <th className="px-4 py-3 font-semibold text-right">BOM Variance</th>
                  <th className="px-4 py-3 font-semibold text-right">Completion Date</th>
                </tr>
              </thead>
              <tbody className={cn("divide-y divide-slate-200 dark:divide-gray-800/50 relative", isSkuLoading && "opacity-50 pointer-events-none")}>
                {skuData?.data && skuData.data.length > 0 ? skuData.data.map((sku, i) => (
                  <tr key={i} className="transition-colors hover:bg-slate-50 dark:hover:bg-gray-800/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 dark:text-gray-200">{sku.sku}</div>
                      <div className="text-xs text-slate-500 dark:text-gray-500 truncate max-w-[250px]">{sku.product_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-700 dark:text-gray-300">{sku.ticket_name}</div>
                      <div className="text-xs text-slate-500">#{sku.ticket_id}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-gray-300 font-medium">
                      {sku.qty}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-gray-300">
                      {Math.floor(sku.avg_seconds_per_unit / 60)}m {Math.round(sku.avg_seconds_per_unit % 60)}s
                    </td>
                    <td className="px-4 py-3 text-right">
                      {sku.bom_variance_pct === 0 ? (
                        <span className="text-slate-400 dark:text-gray-500">-</span>
                      ) : (
                        <span className={cn(
                          "px-2 py-1 rounded-md text-xs font-bold",
                          sku.bom_variance_pct > 0 ? "bg-red-100 text-red-600 dark:bg-red-500/10 dark:text-red-400" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
                        )}>
                          {sku.bom_variance_pct > 0 ? '+' : ''}{sku.bom_variance_pct}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500 dark:text-gray-400">
                      {sku.completion_date ? format(new Date(sku.completion_date), "dd MMM yyyy, HH:mm") : 'Pending'}
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      {isSkuLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" /> : "No SKU data found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          
          {skuData?.meta && skuData.meta.total_pages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between mt-4 px-2 gap-4">
              <div className="text-sm text-slate-500 dark:text-gray-400">
                Showing page <span className="font-medium text-slate-900 dark:text-gray-200">{skuData.meta.page}</span> of <span className="font-medium text-slate-900 dark:text-gray-200">{skuData.meta.total_pages}</span> (Total SKUs: {skuData.meta.total})
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onPageChange(skuData.meta.page - 1)}
                  disabled={skuData.meta.page <= 1 || isSkuLoading}
                  className="bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onPageChange(skuData.meta.page + 1)}
                  disabled={skuData.meta.page >= skuData.meta.total_pages || isSkuLoading}
                  className="bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-700 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-900 dark:hover:text-white"
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
          </>
        )}
      </div>

    </div>
  );
}

function SummaryCard({ title, value, subtitle, icon, gradient, border, textClass, subClass, iconBg }: any) {
  return (
    <div className={cn("p-6 rounded-3xl border bg-gradient-to-br relative overflow-hidden", gradient, border)}>
      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex justify-between items-start">
          <p className={cn("text-sm font-medium opacity-90", subClass)}>{title}</p>
          <div className={cn("p-2 rounded-xl", iconBg)}>
            {icon}
          </div>
        </div>
        <div>
          <h3 className={cn("text-3xl font-black", textClass)}>{value}</h3>
          <p className={cn("text-sm font-medium mt-1", subClass)}>{subtitle}</p>
        </div>
      </div>
    </div>
  );
}

function VarianceBucket({ label, count, avgPct, colorClass, bgClass, badgeClass }: any) {
  return (
    <div className={cn("p-4 rounded-2xl border flex flex-col items-center justify-center text-center", bgClass)}>
      <h4 className={cn("text-3xl font-black mb-1", colorClass)}>{count}</h4>
      <p className="text-xs font-medium text-slate-500 dark:text-gray-400 uppercase tracking-wider mb-2">{label}</p>
      <div className={cn("text-sm font-bold px-3 py-1 rounded-full", colorClass, badgeClass)}>
        Avg {avgPct}
      </div>
    </div>
  );
}
