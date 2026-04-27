"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Clock, User } from "lucide-react";

interface PaymentLogsDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  logs: string | null;
  paymentRefNo: string;
}

export const PaymentLogsDialog: React.FC<PaymentLogsDialogProps> = ({
  open,
  setOpen,
  logs,
  paymentRefNo,
}) => {
  // Parse logs: "[2024-05-12 10:00:00] message (by user@email.com)"
  // Split by newline
  const logEntries = logs
    ? logs.split("\n").filter((l) => l.trim().length > 0)
    : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Activity Logs
            <span className="text-sm font-mono bg-muted px-2 py-0.5 rounded text-muted-foreground">
              {paymentRefNo}
            </span>
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="h-[400px] w-full rounded-md border p-4 bg-muted/30">
          {logEntries.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
              <Clock className="w-8 h-8 mb-2 opacity-20" />
              <p className="text-sm">No activity logs found.</p>
            </div>
          ) : (
            <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-border before:to-transparent">
              {logEntries.map((log, i) => {
                // simple regex to extract timestamp, message, and user
                // format: [2026-04-27 12:30:00] message (by user_email)
                const match = log.match(/^\[(.*?)\] (.*?)(?:\s\(by (.*?)\))?$/);

                let timestamp = "";
                let msg = log;
                let user = "";

                if (match) {
                  timestamp = match[1];
                  msg = match[2];
                  user = match[3] || "";
                }

                return (
                  <div
                    key={i}
                    className="relative flex items-center justify-between group is-active"
                  >
                    {/* Icon */}
                    <div className="flex items-center justify-center w-10 h-10 rounded-full border border-background bg-background shadow shrink-0 z-10">
                      <Clock className="w-4 h-4 text-primary" />
                    </div>
                    {/* Card */}
                    <div className="w-[calc(100%-3rem)] p-3 rounded-lg border bg-card text-card-foreground shadow-sm">
                      <div className="flex flex-col gap-1">
                        <time className="text-[10px] font-mono text-muted-foreground font-bold">
                          {timestamp}
                        </time>
                        <p className="text-sm">{msg}</p>
                        {user && (
                          <div className="flex items-center gap-1 mt-1 text-[10px] text-muted-foreground">
                            <User className="w-3 h-3" />
                            {user}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
