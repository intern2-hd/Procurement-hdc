"use client";

import { Button } from "@/components/ui/button";
import { Loader2, Download, CheckCircle2 } from "lucide-react";

interface AssemblingComponentPanelProps {
  isComponentSheetDownloaded: boolean;
  componentSheetDownloadedAt?: string | null;
  isProductionIssueConfirmed: boolean;
  productionIssueConfirmedAt?: string | null;

  isDownloading: boolean;
  onDownload: () => void;

  isConfirmingProduction: boolean;
  onConfirmProduction: () => void;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTH_ABBR: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

/**
 * The backend stores/returns these timestamps as naive IST wall-clock values,
 * but Flask's default JSON serialization stamps naive datetimes as if they
 * were UTC. Re-parsing that string with `new Date()` re-applies a timezone
 * conversion on top of an already-local value, shifting the displayed time
 * by the IST offset (+5:30). To avoid that, pull the literal Y/M/D/H/M/S
 * digits out of the string and build a local Date from them directly —
 * no conversion, since the digits are already the correct IST wall-clock time.
 */
function parseNaiveIstTimestamp(raw?: string | null): Date | null {
  if (!raw) return null;

  // ISO-like: "2026-07-20T12:38:13" or "2026-07-20 12:38:13" (with/without offset/Z suffix — ignored)
  let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    return new Date(+y, +mo - 1, +d, +h, +mi, +s);
  }

  // RFC1123-ish (Flask default): "Mon, 20 Jul 2026 12:38:13 GMT"
  m = raw.match(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (m) {
    const [, d, monStr, y, h, mi, s] = m;
    const mo = MONTH_ABBR[monStr];
    if (mo !== undefined) {
      return new Date(+y, mo, +d, +h, +mi, +s);
    }
  }

  const fallback = new Date(raw);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function formatIstTimestamp(raw?: string | null): string | null {
  const d = parseNaiveIstTimestamp(raw);
  if (!d) return null;

  const day = ordinal(d.getDate());
  const month = MONTHS[d.getMonth()];
  const year = d.getFullYear();

  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;

  return `${day} ${month}, ${year}, ${hours}:${minutes} ${ampm}`;
}

export default function AssemblingComponentPanel({
  isComponentSheetDownloaded,
  componentSheetDownloadedAt,
  isProductionIssueConfirmed,
  productionIssueConfirmedAt,
  isDownloading,
  onDownload,
  isConfirmingProduction,
  onConfirmProduction,
}: AssemblingComponentPanelProps) {
  if (!isComponentSheetDownloaded) {
    return (
      <div className="mt-4 border-t pt-4">
        <Button
          onClick={onDownload}
          disabled={isDownloading}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          {isDownloading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Generating &amp;
              Sending Notifications...
            </>
          ) : (
            <>
              <Download className="mr-2 h-4 w-4" /> Download Component Deduction
              Sheet
            </>
          )}
        </Button>
      </div>
    );
  }

  const downloadedLabel = formatIstTimestamp(componentSheetDownloadedAt);
  const confirmedLabel = formatIstTimestamp(productionIssueConfirmedAt);

  return (
    <div className="mt-4 border-t pt-4 space-y-4">
      <p className="text-xs text-green-600 dark:text-green-400 flex items-start gap-1">
        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          Component sheet downloaded
          {downloadedLabel ? ` on ${downloadedLabel}` : ""}. Vinculum / Packaging /
          Production notifications sent — this action is locked.
        </span>
      </p>

      {/* Production Issue Confirmation */}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={isProductionIssueConfirmed}
          disabled={isProductionIssueConfirmed || isConfirmingProduction}
          onChange={() => {
            if (!isProductionIssueConfirmed && !isConfirmingProduction) {
              onConfirmProduction();
            }
          }}
          className="h-4 w-4 rounded border-gray-300 dark:border-gray-700 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
        />
        <label className="text-sm text-gray-700 dark:text-gray-200">
          {isConfirmingProduction
            ? "Confirming..."
            : isProductionIssueConfirmed
              ? `Production materials issued${
                  confirmedLabel ? ` (${confirmedLabel})` : ""
                }`
              : "Mark production materials issued"}
        </label>
      </div>
    </div>
  );
}
