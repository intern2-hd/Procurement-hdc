import type { Metadata } from "next";
import { Toaster } from "sonner";
import type React from "react";

export const metadata: Metadata = {
  title: "Leader Task Portal | Hair Drama",
  description: "Mobile task portal for group leaders",
};

export default function LeaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {children}
      <Toaster position="top-center" richColors />
    </div>
  );
}
