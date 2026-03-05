"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IssueService } from "@/middleware";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
  TrendingUp,
  Activity,
  BarChart3,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from "recharts";
import { cn } from "@/lib/utils";

const StatCard = ({ title, value, icon: Icon, color, subValue }: any) => (
  <Card className="overflow-hidden border group hover:shadow-lg transition-all duration-300 bg-background/50 backdrop-blur-xl">
    <CardContent className="p-6">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            {title}
          </p>
          <div className="flex items-baseline gap-2">
            <h3 className="text-3xl font-bold tracking-tight">{value}</h3>
            {subValue && (
              <span className="text-xs text-muted-foreground">{subValue}</span>
            )}
          </div>
        </div>
        <div
          className={cn(
            "p-4 rounded-2xl transition-all duration-500 group-hover:rotate-12 group-hover:scale-110 shadow-inner",
            color,
          )}
        >
          <Icon className="w-6 h-6" />
        </div>
      </div>
      <div className="mt-4 h-1.5 w-full bg-muted rounded-full overflow-hidden">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-1000 ease-out",
            color.split(" ")[0].replace("text-", "bg-"),
          )}
          style={{ width: "75%" }}
        />
      </div>
    </CardContent>
  </Card>
);

export default function IssueStats() {
  const { data: statsRes, isLoading } = useQuery({
    queryKey: ["issue-stats"],
    queryFn: () => IssueService.getStats(),
  });

  const stats = (statsRes as any) || {
    open: 0,
    in_progress: 0,
    resolved: 0,
    velocity: 0,
    trend: [],
  };
  const total =
    (stats.unassigned || 0) +
    (stats.open || 0) +
    (stats.in_progress || 0) +
    (stats.resolved || 0);

  if (isLoading)
    return (
      <div className="space-y-8 p-1">
        <div className="h-12 w-48 bg-muted animate-pulse rounded-lg" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card
              key={i}
              className="h-32 animate-pulse bg-muted/50 border-dashed"
            />
          ))}
        </div>
        <Card className="h-64 animate-pulse bg-muted/30" />
      </div>
    );

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-1000">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-primary/10 rounded-2xl shadow-inner border border-primary/20">
            <Activity className="w-6 h-6 text-primary animate-pulse" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text text-transparent">
              Analytics Dashboard
            </h1>
            <p className="text-sm text-muted-foreground flex items-center gap-1.5">
              <span className="flex h-2 w-2 rounded-full bg-green-500" />
              Live performance metrics
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Total Backlog"
          value={total}
          icon={BarChart3}
          color="text-blue-500 bg-blue-500/10 dark:bg-blue-500/20"
          subValue="System Total"
        />
        <StatCard
          title="Not Assigned"
          value={stats.unassigned || 0}
          icon={AlertTriangle}
          color="text-rose-500 bg-rose-500/10 dark:bg-rose-500/20"
          subValue="Awaiting Owner"
        />
        <StatCard
          title="In Progress"
          value={stats.in_progress || 0}
          icon={Clock}
          color="text-amber-500 bg-amber-500/10 dark:bg-amber-500/20"
          subValue="Active"
        />
        <StatCard
          title="Resolved"
          value={stats.resolved || 0}
          icon={CheckCircle2}
          color="text-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/20"
          subValue="Completed"
        />
        <StatCard
          title="Avg. Velocity"
          value={stats.velocity || 0}
          icon={TrendingUp}
          color="text-indigo-500 bg-indigo-500/10 dark:bg-indigo-500/20"
          subValue="Days / Issue"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-7">
        <Card className="lg:col-span-12 border bg-background/50 backdrop-blur-xl group overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-7">
            <div className="space-y-1">
              <CardTitle className="text-xl font-semibold flex items-center gap-2">
                <Activity className="w-5 h-5 text-emerald-500" />
                30-Day Resolution Velocity
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Historical trend of issues resolved across the warehouse
              </p>
            </div>
            <div className="hidden md:flex items-center gap-2 bg-muted/50 p-1 rounded-lg border">
              <div className="px-3 py-1 bg-background rounded-md text-xs font-medium shadow-sm border text-primary">
                Daily Trend
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.trend || []}>
                  <defs>
                    <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="hsl(var(--primary))"
                        stopOpacity={0.8}
                      />
                      <stop
                        offset="100%"
                        stopColor="hsl(var(--primary))"
                        stopOpacity={0.3}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="hsl(var(--muted-foreground))"
                    opacity={0.1}
                  />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    dy={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: "hsl(var(--muted))", opacity: 0.1 }}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="bg-background/90 backdrop-blur-md border rounded-xl p-3 shadow-2xl animate-in zoom-in-95 duration-200">
                            <p className="text-xs font-bold text-muted-foreground mb-1">
                              {payload[0].payload.date}
                            </p>
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-2 rounded-full bg-primary" />
                              <p className="text-sm font-bold">
                                {payload[0].value} Issues Resolved
                              </p>
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Bar
                    dataKey="resolved"
                    fill="url(#barGradient)"
                    radius={[6, 6, 0, 0]}
                    barSize={40}
                    animationDuration={1500}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
