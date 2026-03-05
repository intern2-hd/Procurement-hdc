"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { LayoutDashboard, List } from "lucide-react";

export default function IssuesLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const tabs = [
    { name: "Overview", href: "/issues/overview", icon: LayoutDashboard },
    { name: "Issues List", href: "/issues/list", icon: List },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-background/50">
      <div className="flex-1">{children}</div>
    </div>
  );
}
