"use client";

import { useParams } from 'next/navigation';
import WorkerQcDeatails from "@/components/warehouseQcProcess/WorkerQcDeatails";

export default function QcGateEntryDetailPage() {
  const params = useParams<{ id: string }>();
  return <WorkerQcDeatails gateEntryId={parseInt(params.id ?? '0', 10)} />;
}
