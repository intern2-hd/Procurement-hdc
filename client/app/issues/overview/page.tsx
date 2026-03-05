"use client";

import IssueStats from "@/components/issue/IssueStats";

export default function IssuesOverviewPage() {
  return (
    <div className="container mx-auto p-6 md:p-8 animate-in fade-in duration-700">
      <IssueStats />
    </div>
  );
}
