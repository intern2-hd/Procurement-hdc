"use client";

import { useEffect, useState } from "react";
import useTimestampStore from "@/stores/timestampStore";
import { differenceInHours } from "date-fns";
import { parseFlexibleDate, formatRelativeTime } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

export function StaleDataWarning() {
  const [open, setOpen] = useState(false);
  const [staleItems, setStaleItems] = useState<
    { name: string; time: string | null; owner: string }[]
  >([]);
  const [hasFetched, setHasFetched] = useState(false);

  const {
    inventoryTime,
    tallySyncTime,
    vinculumTime,
    pendencyTime,
    tallyConnectorSyncStatus,
    tallyConnectorSyncTime,
    fetchTimestamps,
  } = useTimestampStore();

  useEffect(() => {
    // Force-fetch fresh timestamps on mount (bypass 5 min cache).
    // Only mark hasFetched=true if the fetch actually succeeded (returned true).
    fetchTimestamps(true).then((success) => {
      if (success) setHasFetched(true);
    });
  }, [fetchTimestamps]);

  useEffect(() => {
    // Only evaluate staleness AFTER the fresh fetch has completed.
    // This prevents the popup from firing on stale localStorage-hydrated values.
    if (!hasFetched) return;

    const items = [
      { name: "Ageing analysis", time: inventoryTime, owner: "Bhaskar" },
      { name: "Tally Sync", time: tallySyncTime, owner: "No owner" },
      { name: "Vinculum Sync", time: vinculumTime, owner: "No owner" },
      { name: "Pendency Uploaded", time: pendencyTime, owner: "Drashty" },
    ];

    const parseDateSafe = (val: string | null | undefined): Date | null => {
      if (!val) return null;
      try {
        const str = String(val).trim();
        // If "DD/MM/YYYY, HH:MM:SS" (Tally format)
        if (str.includes("/")) {
          const [datePart, timePart] = str.split(",");
          const [d, m, y] = datePart.trim().split("/").map(Number);
          const parsed = timePart ? new Date(`${m}/${d}/${y} ${timePart.trim()}`) : new Date(y, m - 1, d);
          if (isValid(parsed)) return parsed;
        }
        const d = new Date(str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str);
        if (isValid(d)) return d;
        const dFallback = new Date(str);
        if (isValid(dFallback)) return dFallback;
      } catch {}
      return null;
    };

    const stale = items.filter((item) => {
      if (!item.time) return false;
      const parsedDate = parseFlexibleDate(item.time);
      if (!parsedDate) return false;
      const diff = differenceInHours(new Date(), parsedDate);
      return diff > 24;
    });

    if (tallyConnectorSyncStatus === "failed") {
      stale.push({
        name: "Tally Connector Sync Failed",
        time: tallyConnectorSyncTime,
        owner: "Shiva",
      });
    }

    if (stale.length > 0) {
      setStaleItems(stale);
      setOpen(true);
    }
  }, [
    hasFetched,
    inventoryTime,
    tallySyncTime,
    vinculumTime,
    pendencyTime,
    tallyConnectorSyncStatus,
    tallyConnectorSyncTime,
  ]);

  const renderRelativeTime = (timeStr: string | null | undefined) => {
    if (!timeStr) return "N/A";
    try {
      const str = String(timeStr).trim();
      let d: Date | null = null;
      if (str.includes("/")) {
        const [datePart, timePart] = str.split(",");
        const [day, m, y] = datePart.trim().split("/").map(Number);
        d = timePart ? new Date(`${m}/${day}/${y} ${timePart.trim()}`) : new Date(y, m - 1, day);
      } else {
        d = new Date(str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str);
        if (!isValid(d)) d = new Date(str);
      }
      if (d && isValid(d)) {
        return formatDistanceToNow(d, { addSuffix: true });
      }
    } catch {}
    return "N/A";
  };

  return (
    <Dialog open={open}>
      <DialogContent
        className="sm:max-w-md border-red-500/50 shadow-lg shadow-red-500/20 [&>button]:hidden"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertCircle className="h-5 w-5" />
            Warning: Stale Data Detected
          </DialogTitle>
          <DialogDescription>
            The following data has not been updated in over 24 hours. Please contact
            the responsible person to update it.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {staleItems.map((item, index) => (
            <div
              key={index}
              className="flex flex-col gap-1 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3"
            >
              <div className="font-semibold text-red-600 dark:text-red-400">
                {item.name}
              </div>
              <div className="text-sm flex justify-between mt-1">
                <span className="font-bold text-red-600 dark:text-red-400">
                  Updated: {formatRelativeTime(item.time)}
                </span>
                <span className="font-medium text-foreground">
                  Responsible: {item.owner}
                </span>
              </div>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button onClick={() => setOpen(false)} className="w-full sm:w-auto">
            Okay
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
