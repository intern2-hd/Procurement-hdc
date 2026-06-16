import WorkerQcDeatails from "@/components/warehouseQcProcess/WorkerQcDeatails";

export default function QcGateEntryDetailPage({ params }: { params: { id: string } }) {
  return <WorkerQcDeatails gateEntryId={parseInt(params.id, 10)} />;
}
