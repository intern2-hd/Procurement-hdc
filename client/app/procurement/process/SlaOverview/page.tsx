"use client";

import React, { useEffect, useState } from "react";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

import GateEntrySLAMonitor from "@/components/GateEntrySLAMonitor";

import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

import {
  RefreshCw,
  ArrowLeft,
  LayoutDashboard,
  Filter,
} from "lucide-react";

import { useRouter } from "next/navigation";

export default function SlaOverviewPage() {
  const router = useRouter();

  const [dashboardData, setDashboardData] = useState<any>(null);

  const [isLoading, setIsLoading] = useState(true);

  const [filters, setFilters] = useState({
    startDate: "",
    endDate: "",
    breachedOnly: false,
  });

  const fetchDashboardData = async () => {
    try {
      setIsLoading(true);

      const response =
        await GateEntryPointService.getDashboardOverview(
          filters.startDate || undefined,
          filters.endDate || undefined,
          filters.breachedOnly
        );

      console.log("Dashboard Response:", response);

      setDashboardData(response);
    } catch (error) {
      console.error("Dashboard Error:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50/50">
      {/* TOP BAR */}
      <div className="bg-white border-b border-slate-100 px-8 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            className="rounded-xl text-slate-500 hover:bg-slate-50"
          >
            <ArrowLeft size={18} className="mr-2" />
            Back
          </Button>

          <div className="h-6 w-px bg-slate-200" />

          <h2 className="font-black text-slate-900 flex items-center gap-2">
            <LayoutDashboard
              size={18}
              className="text-blue-600"
            />

            SLA Performance Dashboard
          </h2>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchDashboardData}
          disabled={isLoading}
          className="rounded-xl font-bold border-slate-200 bg-white"
        >
          <RefreshCw
            size={16}
            className={`mr-2 ${
              isLoading ? "animate-spin" : ""
            }`}
          />

          Refresh
        </Button>
      </div>

      <div className="p-8 max-w-[1700px] mx-auto space-y-6">
        {/* FILTER SECTION */}
        <div className="bg-white border border-slate-100 rounded-[2rem] p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Filter size={18} className="text-slate-500" />

            <h3 className="font-bold text-slate-900">
              Dashboard Filters
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-5 items-end">
            {/* START DATE */}
            <div>
              <label className="text-sm font-semibold text-slate-700 mb-2 block">
                Start Date
              </label>

              <Input
                type="date"
                value={filters.startDate}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    startDate: e.target.value,
                  })
                }
              />
            </div>

            {/* END DATE */}
            <div>
              <label className="text-sm font-semibold text-slate-700 mb-2 block">
                End Date
              </label>

              <Input
                type="date"
                value={filters.endDate}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    endDate: e.target.value,
                  })
                }
              />
            </div>

            {/* BREACHED FILTER */}
            <div className="flex items-center gap-3 h-10">
              <Checkbox
                checked={filters.breachedOnly}
                onCheckedChange={(checked) =>
                  setFilters({
                    ...filters,
                    breachedOnly: !!checked,
                  })
                }
              />

              <span className="text-sm font-medium">
                Only SLA Breached
              </span>
            </div>

            {/* APPLY BUTTON */}
            <Button
              onClick={fetchDashboardData}
              disabled={isLoading}
              className="rounded-xl h-10"
            >
              {isLoading ? "Loading..." : "Apply Filters"}
            </Button>
          </div>
        </div>

        {/* CONTENT */}
        {isLoading ? (
          <SLALoader />
        ) : (
          <GateEntrySLAMonitor
            data={dashboardData}
            onRefresh={fetchDashboardData}
          />
        )}
      </div>
    </div>
  );
}

/** SKELETON LOADER **/
function SLALoader() {
  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        {[...Array(8)].map((_, i) => (
          <div
            key={i}
            className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm"
          >
            <div className="space-y-4">
              <Skeleton className="h-4 w-32 rounded-lg" />

              <Skeleton className="h-10 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      {/* TABLE LOADER */}
      <div className="bg-white rounded-[2rem] border border-slate-100 p-6 space-y-5">
        <Skeleton className="h-8 w-64 rounded-xl" />

        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-6 gap-4"
          >
            {[...Array(6)].map((_, j) => (
              <Skeleton
                key={j}
                className="h-12 rounded-xl"
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}