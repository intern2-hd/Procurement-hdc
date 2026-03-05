"use client";

import IssueList from "@/components/issue/IssueList";

export default function IssuesListPage() {
  return (
    <div className="container mx-auto p-6 md:p-8 animate-in fade-in duration-700">
      <IssueList />
    </div>
  );
}
