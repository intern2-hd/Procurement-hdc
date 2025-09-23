"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";

interface Metric {
  label: string;
  value: string | number;
}

interface ChartData {
  name: string;
  value: number;
}

interface DashboardQuadrantCardProps {
  title: string;
  kpi: string | number;
  kpiLabel?: string;
  metrics: Metric[];
  linkHref: string;
  Icon: LucideIcon;
  chartData: ChartData[];
  chartColors: string[];
}

// Custom Tooltip Component for the chart
const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="rounded-lg border bg-popover p-2 text-sm text-popover-foreground shadow-sm">
        <p className="font-medium">{`${data.name}: ${data.value}`}</p>
      </div>
    );
  }
  return null;
};

export const DashboardQuadrantCard = ({
  title,
  kpi,
  kpiLabel,
  metrics,
  linkHref,
  Icon,
  chartData,
  chartColors,
}: DashboardQuadrantCardProps) => {
  // Calculate the total value of all metrics for percentage calculations
  const totalValue = metrics.reduce((sum, metric) => sum + Number(metric.value), 0);

  return (
    <Link href={linkHref} className="block group">
      <Card className="flex flex-col h-full transition-transform duration-200 ease-in-out group-hover:-translate-y-1 group-hover:shadow-lg">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent className="flex-1 grid grid-cols-2 gap-4 items-center">
          {/* Left Side: KPIs and NEW Progress Bars */}
          <div className="flex flex-col justify-center h-full">
            <div className="text-4xl font-bold">{kpi}</div>
            {kpiLabel && (
              <p className="text-xs text-muted-foreground">{kpiLabel}</p>
            )}
            {/* NEW: Progress Bar Section */}
            <div className="mt-4 space-y-3">
              {metrics.map((metric, index) => {
                const percentage =
                  totalValue > 0 ? (Number(metric.value) / totalValue) * 100 : 0;
                return (
                  <div key={metric.label}>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs text-muted-foreground">
                        {metric.label}
                      </span>
                      <span className="text-sm font-semibold">{metric.value}</span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2">
                      <div
                        className="h-2 rounded-full"
                        style={{
                          width: `${percentage}%`,
                          backgroundColor: chartColors[index],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Side: Donut Chart */}
          <div className="h-full w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height={120}>
              <PieChart>
                <Tooltip
                  cursor={{ fill: "transparent" }}
                  content={<CustomTooltip />}
                />
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={30}
                  outerRadius={50}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={chartColors[index % chartColors.length]}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
};
