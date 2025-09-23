"use client"; // <-- THIS IS THE FIX

import { useEffect, useState } from "react";
import { DashboardQuadrantCard } from "@/components/ui/DashboardQuadrantCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Package, DollarSign, Truck, Users } from "lucide-react";
import { DashboardService } from "@/middleware";

interface ScorecardData {
  score_percentage: number;
  ticks: number;
  exclamations: number;
  crosses: number;
  total_metrics: number;
}

export default function DashboardOverviewPage() {
  const [inventoryData, setInventoryData] = useState<ScorecardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchInventorySummary = async () => {
      setIsLoading(true);
      try {
        const result = await DashboardService.getInventoryScorecard({});
        setInventoryData(result.thirty_day_scorecard);
      } catch (error) {
        console.error("Failed to fetch inventory summary:", error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchInventorySummary();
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

    const chartColors = ["#22c55e", "#f59e0b", "#ef4444"]; // Green, Amber, Red

    return (
      <DashboardQuadrantCard
        title="Inventory Health"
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

  return (
    <div className="flex flex-col h-full">
      <h1 className="text-2xl font-bold mb-6">Dashboard Overview</h1>
      <div className="flex-grow grid grid-cols-1 md:grid-cols-2 grid-rows-1 md:grid-rows-2 gap-6">
        {/* Quadrant 1: Live Inventory Data */}
        {renderInventoryCard()}

        {/* Quadrant 2: Sales (Dummy Data with Chart) */}
        <DashboardQuadrantCard
          title="Sales Performance"
          kpi="$15,230"
          kpiLabel="Revenue Today"
          metrics={[
            { label: "Online", value: "$12k" },
            { label: "In-Store", value: "$3.2k" },
          ]}
          linkHref="/sales"
          Icon={DollarSign}
          chartData={[
            { name: "Online", value: 12000 },
            { name: "In-Store", value: 3200 },
          ]}
          chartColors={["#3b82f6", "#8b5cf6"]} // Blue, Purple
        />

        {/* Quadrant 3: Fulfillment (Dummy Data with Chart) */}
        <DashboardQuadrantCard
          title="Order Fulfillment"
          kpi="98.2%"
          kpiLabel="On-Time Shipping"
          metrics={[
            { label: "Shipped", value: 1024 },
            { label: "Pending", value: 45 },
          ]}
          linkHref="/orders"
          Icon={Truck}
          chartData={[
            { name: "Shipped", value: 1024 },
            { name: "Pending", value: 45 },
          ]}
          chartColors={["#14b8a6", "#f97316"]} // Teal, Orange
        />

        {/* Quadrant 4: Customers (Dummy Data with Chart) */}
        <DashboardQuadrantCard
          title="Customer Satisfaction"
          kpi="4.8/5"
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
          chartColors={["#10b981", "#f43f5e"]} // Emerald, Rose
        />
      </div>
    </div>
  );
}
