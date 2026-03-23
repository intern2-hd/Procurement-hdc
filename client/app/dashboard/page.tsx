"use client";

import { useEffect, useState, useMemo } from "react";
import { DashboardQuadrantCard } from "@/components/ui/DashboardQuadrantCard";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Package,
  DollarSign,
  ShieldCheck,
  Users,
  ShoppingCart,
} from "lucide-react";
import { DashboardService } from "@/middleware";
import useStore from "@/stores/authStore";
import { dashboardCardsConfig } from "@/config/permissions";
import { withAuth } from "@/components/auth/withAuth";
import { is } from "date-fns/locale";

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

function DashboardOverviewPage() {
  const [inventoryData, setInventoryData] = useState<InventoryScorecardData | null>(
    null,
  );
  // NEW: State for profitability data
  const [profitabilityData, setProfitabilityData] =
    useState<ProfitabilityScorecardData | null>(null);
  const [reliabilityData, setReliabilityData] =
    useState<ReliabilityScorecardData | null>(null);
  const [isInventoryLoading, setIsInventoryLoading] = useState(true);
  const [isProfitabilityLoading, setIsProfitabilityLoading] = useState(true);
  const [isReliabilityLoading, setIsReliabilityLoading] = useState(true);
  const role = useStore((state) => state.user?.role);

  const accessibleCards = useMemo(() => {
    return dashboardCardsConfig.filter(
      (card) => role !== undefined && card.roles.includes(role),
    );
  }, [role]);

  const desiredFilters = {
    product_type: "finished_goods",
    value: "HIGH",
    utilization: "HIGH",
  };
  useEffect(() => {
    // Check if the user can see this card BEFORE making the API call
    if (accessibleCards.some((card) => card.id === "inventory")) {
      DashboardService.getInventoryScorecard(desiredFilters)
        .then((result) => setInventoryData(result.thirty_day_scorecard))
        .catch((error) => console.error("Failed to fetch inventory data:", error))
        .finally(() => setIsInventoryLoading(false));
    } else {
      setIsInventoryLoading(false); // If not accessible, just stop loading
    }
  }, [accessibleCards]); // This effect depends on the list of accessible cards

  // useEffect for Profitability Data
  useEffect(() => {
    if (accessibleCards.some((card) => card.id === "profitability")) {
      DashboardService.getProfitabilityScorecard({ ...desiredFilters, x_factor: 4 })
        .then((result) => setProfitabilityData(result as any))
        .catch((error) =>
          console.error("Failed to fetch profitability data:", error),
        )
        .finally(() => setIsProfitabilityLoading(false));
    } else {
      setIsProfitabilityLoading(false);
    }
  }, [accessibleCards]);

  // useEffect for Reliability Data
  useEffect(() => {
    if (accessibleCards.some((card) => card.id === "reliability")) {
      DashboardService.getReliabilityScorecard(desiredFilters)
        .then((result) => setReliabilityData(result))
        .catch((error) => console.error("Failed to fetch reliability data:", error))
        .finally(() => setIsReliabilityLoading(false));
    } else {
      setIsReliabilityLoading(false);
    }
  }, [accessibleCards]);

  const renderInventoryCard = () => {
    if (isInventoryLoading || !inventoryData) {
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
    if (isProfitabilityLoading || !profitabilityData) {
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
    if (isReliabilityLoading || !reliabilityData) {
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
        Icon={ShieldCheck}
        chartData={[
          { name: "Reliable", value: reliabilityData.ticks },
          { name: "Needs Vendors", value: reliabilityData.crosses },
        ]}
        chartColors={["#14b8a6", "#f97316"]}
      />
    );
  };
  const renderConvertabilityCard = () => {
    // This card uses static data for now
    return (
      <DashboardQuadrantCard
        title="Product Convertability"
        kpi="60%"
        kpiLabel="Average Rating"
        metrics={[
          { label: "Positive", value: 450 },
          { label: "Negative", value: 12 },
          { label: "Neutral", value: 12 },
        ]}
        linkHref="/support"
        Icon={Users}
        chartData={[
          { name: "Positive", value: 450 },
          { name: "Negative", value: 12 },
          { name: "Neutral", value: 12 },
        ]}
        chartColors={["#10b981", "#f59e0b", "#f43f5e"]}
      />
    );
  };

  const renderCardById = (id: string) => {
    switch (id) {
      case "inventory":
        return renderInventoryCard();
      case "convertability":
        return renderConvertabilityCard();
      case "profitability":
        return renderProfitabilityCard();
      case "reliability":
        return renderReliabilityCard();
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col h-full">
      <h1 className="text-2xl font-bold mb-6">Dashboard Overview</h1>
      <div className="flex-grow grid grid-cols-1 md:grid-cols-2 grid-rows-1 md:grid-rows-2 gap-6">
        {/* CHANGED: Map over the accessible cards and render them dynamically */}
        {accessibleCards.map((card) => (
          <div key={card.id}>{renderCardById(card.id)}</div>
        ))}
      </div>
    </div>
  );
}
export default withAuth(DashboardOverviewPage, [1, 2, 3, 5, 7]);
