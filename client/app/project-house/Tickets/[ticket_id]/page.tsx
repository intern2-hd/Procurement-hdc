"use client";

import { useParams } from "next/navigation";

export default function TicketDetailPage() {
  const params = useParams<{ ticket_id: string }>();
  const ticketId = params.ticket_id ?? "unknown";

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold">Ticket Details</h1>
      <p className="mt-2 text-muted-foreground">Ticket ID: {ticketId}</p>
    </div>
  );
}
