"use client";

import React, { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import HeroTargetsTab from "@/components/planners/HeroTargetsTab";
import HeroPlanningTab from "@/components/planners/HeroPlanningTab";
import HeroUnallocatedTab from "@/components/planners/HeroUnallocatedTab";
import { Target, Calendar, ClipboardList } from "lucide-react";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";

export default function HeroSKUsPage() {
  const router = useRouter();
  const validationToken = useStore((s) => s.validationToken);
  const [activeTab, setActiveTab] = useState("targets");

  useEffect(() => {
    validationToken().then((valid) => {
      if (!valid) router.push("/auth/login");
    });
  }, [validationToken, router]);

  return (
    <div className="flex-1 overflow-hidden flex flex-col bg-background relative h-full">
      <div className="p-4 border-b flex items-center justify-between bg-muted/10 shrink-0">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Target className="w-5 h-5 text-primary" />
            Hero SKUs Target & Planning
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage channel-wise targets, production planning, and inward allocations
          </p>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="flex-1 flex flex-col min-h-0"
      >
        <div className="px-4 pt-3 border-b shrink-0">
          <TabsList className="grid w-full max-w-md grid-cols-3 h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground">
            <TabsTrigger
              value="targets"
              className="flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <Target className="w-4 h-4" />
              Targets
            </TabsTrigger>
            <TabsTrigger
              value="planning"
              className="flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <Calendar className="w-4 h-4" />
              Planning
            </TabsTrigger>
            <TabsTrigger
              value="unallocated"
              disabled
              className="flex items-center gap-2 rounded-sm px-3 py-1.5 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <ClipboardList className="w-4 h-4" />
              Unallocated
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="targets"
          className="flex-1 flex flex-col min-h-0 m-0 data-[state=active]:flex"
        >
          <HeroTargetsTab />
        </TabsContent>
        <TabsContent
          value="planning"
          className="flex-1 flex flex-col min-h-0 m-0 data-[state=active]:flex"
        >
          <HeroPlanningTab />
        </TabsContent>
        <TabsContent
          value="unallocated"
          className="flex-1 flex flex-col min-h-0 m-0 data-[state=active]:flex"
        >
          <HeroUnallocatedTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
