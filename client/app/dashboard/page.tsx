"use client";

import { useEffect, useState } from "react";
import { DashboardQuadrantCard } from "@/components/ui/DashboardQuadrantCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Package, DollarSign, ShieldCheck, Users } from "lucide-react";
import { DashboardService } from "@/middleware";

// --- Type Definitions ---
interface InventoryScorecardData {
  score_percentage: number;
  ticks: number;
  exclamations: number;
  crosses: number;
  zeros: number;
  total_metrics: number;
}

// NEW: Type for the profitability scorecard
interface ProfitabilityScorecardData {
  score_percentage: number;
  ticks: number;
  crosses: number;
  total_metrics: number;
}
interface ReliabilityScorecardData {
  score_percentage: number;
  ticks: number;
  crosses: number;
  total_products: number;
}

export default function DashboardOverviewPage() {
  const [inventoryData, setInventoryData] = useState<InventoryScorecardData | null>(
    null,
  );
  // NEW: State for profitability data
  const [profitabilityData, setProfitabilityData] =
    useState<ProfitabilityScorecardData | null>(null);
  const [reliabilityData, setReliabilityData] =
    useState<ReliabilityScorecardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // MODIFIED: useEffect to fetch all data at once for efficiency
  useEffect(() => {
    const fetchDashboardSummaries = async () => {
      setIsLoading(true);
      const desiredFilters = {
        product_type: "finished_goods",
        value: "HIGH",
        utilization: "HIGH",
      };
      try {
        // Fetch both inventory and profitability data in parallel
        const [inventoryResult, profitabilityResult, reliabilityResult] =
          await Promise.all([
            DashboardService.getInventoryScorecard(desiredFilters),
            DashboardService.getProfitabilityScorecard({
              ...desiredFilters,
              x_factor: 4,
            }), // Using default x-factor of 4
            DashboardService.getReliabilityScorecard(desiredFilters),
          ]);

        setInventoryData(inventoryResult.thirty_day_scorecard);
        setProfitabilityData(profitabilityResult as any); // Using 'as any' to match the direct response
        setReliabilityData(reliabilityResult);
      } catch (error) {
        console.error("Failed to fetch dashboard summary data:", error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchDashboardSummaries();
  }, []);

  const renderInventoryCard = () => {
    if (isLoading || !inventoryData) {
      return <Skeleton className="h-full w-full min-h-[220px]" />;
    }
    const metrics = [
      { label: "In Stock", value: inventoryData.ticks },
      { label: "Overstock", value: inventoryData.exclamations },
      { label: "Understock", value: inventoryData.crosses },
    ];
    const chartData = [
      { name: "In Stock", value: inventoryData.ticks },
      { name: "Overstock", value: inventoryData.exclamations },
      { name: "Understock", value: inventoryData.crosses },
    ];
    const chartColors = ["#22c55e", "#f59e0b", "#ef4444"];

    return (
      <DashboardQuadrantCard
        title="Product Availability"
        kpi={`${inventoryData.score_percentage}%`}
        kpiLabel="Stock Health Score"
        metrics={metrics}
        linkHref="/dashboard/inventory"
        Icon={Package}
        chartData={chartData}
        chartColors={chartColors}
      />
    );
  };

  // NEW: Render function for the profitability card
  const renderProfitabilityCard = () => {
    if (isLoading || !profitabilityData) {
      return <Skeleton className="h-full w-full min-h-[220px]" />;
    }
    const metrics = [
      { label: "Products Pass", value: profitabilityData.ticks },
      { label: "Products Fail", value: profitabilityData.crosses },
    ];
    const chartData = [
      { name: "Pass", value: profitabilityData.ticks },
      { name: "Fail", value: profitabilityData.crosses },
    ];
    const chartColors = ["#3b82f6", "#ef4444"]; // Blue, Red

    return (
      <DashboardQuadrantCard
        title="Product Profitability"
        kpi={`${profitabilityData.score_percentage}%`}
        kpiLabel="Passing X-Factor (4)"
        metrics={metrics}
        linkHref="/dashboard/profitability"
        Icon={DollarSign}
        chartData={chartData}
        chartColors={chartColors}
      />
    );
  };
  const renderReliabilityCard = () => {
    if (isLoading || !reliabilityData) {
      return <Skeleton className="h-full w-full min-h-[220px]" />;
    }
    const metrics = [
      { label: "Reliable (3 Vendors)", value: reliabilityData.ticks },
      { label: "Needs Vendors", value: reliabilityData.crosses },
    ];
    return (
      <DashboardQuadrantCard
        title="Product Reliability"
        kpi={`${reliabilityData.score_percentage}%`}
        kpiLabel="Products with 3 Vendors"
        metrics={metrics}
        linkHref="/dashboard/reliability"
        Icon={ShieldCheck} // New Icon
        chartData={[
          { name: "Reliable", value: reliabilityData.ticks },
          { name: "Needs Vendors", value: reliabilityData.crosses },
        ]}
        chartColors={["#14b8a6", "#f97316"]}
      />
    );
  };

  return (
    <div className="flex flex-col h-full">
      <h1 className="text-2xl font-bold mb-6">Dashboard Overview</h1>
      <div className="flex-grow grid grid-cols-1 md:grid-cols-2 grid-rows-1 md:grid-rows-2 gap-6">
        {/* Quadrant 1: Live Inventory Data */}
        {renderInventoryCard()}

        <DashboardQuadrantCard
          title="Product Convertability"
          kpi="60%"
          kpiLabel="Average Rating"
          metrics={[
            { label: "Positive", value: 450 },
            { label: "Negative", value: 12 },
          ]}
          linkHref="/support"
          Icon={Users}
          chartData={[
            { name: "Positive", value: 450 },
            { name: "Negative", value: 12 },
          ]}
          chartColors={["#10b981", "#f43f5e"]}
        />

        {/* MODIFIED: Replaced dummy sales card with the new live one */}
        {renderProfitabilityCard()}

        {renderReliabilityCard()}
      </div>
    </div>
  );
}
