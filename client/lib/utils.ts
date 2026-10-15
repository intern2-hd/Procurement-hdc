import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

import { format, formatDistanceToNow } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Safely parses date inputs across formats including:
 * - DD/MM/YYYY or DD-MM-YYYY (with optional 12h/24h time and AM/PM)
 * - ISO 8601 strings (YYYY-MM-DDTHH:mm:ss...)
 * - Native Date objects and millisecond timestamps
 * Returns null if the value is missing or invalid.
 */
export function parseFlexibleDate(
  input: string | Date | number | null | undefined,
): Date | null {
  if (!input) return null;
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
  if (typeof input === "number") {
    const d = new Date(input);
    return isNaN(d.getTime()) ? null : d;
  }
  const str = String(input).trim();
  if (!str) return null;

  // Match DD/MM/YYYY or DD-MM-YYYY with optional time
  const dmyMatch = str.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[,\s]+(.*))?$/,
  );
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1; // 0-indexed
    const year = parseInt(dmyMatch[3], 10);
    const timePart = (dmyMatch[4] || "").trim();

    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      if (timePart) {
        const timeMatch = timePart.match(
          /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*([aApP][mM]))?$/,
        );
        if (timeMatch) {
          let hours = parseInt(timeMatch[1], 10);
          const minutes = parseInt(timeMatch[2], 10);
          const seconds = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
          const meridian = timeMatch[4] ? timeMatch[4].toUpperCase() : null;

          if (meridian === "PM" && hours < 12) hours += 12;
          if (meridian === "AM" && hours === 12) hours = 0;

          const date = new Date(year, month, day, hours, minutes, seconds);
          if (!isNaN(date.getTime())) return date;
        }
      } else {
        const date = new Date(year, month, day);
        if (!isNaN(date.getTime())) return date;
      }
    }
  }

  // Fallback to native Date constructor (e.g. ISO 8601 strings)
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a date relative to now (e.g. "2 hours ago").
 * Handles DD/MM/YYYY, ISO strings, etc., and will never throw RangeError on invalid dates.
 */
export function formatRelativeTime(
  dateInput: string | Date | number | null | undefined,
  options: { addSuffix?: boolean } = { addSuffix: true },
): string {
  if (!dateInput) return "N/A";
  const date = parseFlexibleDate(dateInput);
  if (!date) {
    return typeof dateInput === "string" ? dateInput : "N/A";
  }
  try {
    return formatDistanceToNow(date, options);
  } catch {
    return typeof dateInput === "string" ? dateInput : "N/A";
  }
}

export function formatCustomDate(dateString: string | Date) {
  if (!dateString) return "N/A";
  try {
    const date = new Date(dateString);
    return format(date, "do MMM, yyyy h:mm a");
  } catch (error) {
    return "Invalid Date";
  }
}

export function formatDateOnly(dateString: string | Date | null) {
  if (!dateString) return "N/A";
  try {
    const dStr =
      typeof dateString === "string"
        ? dateString.split("T")[0]
        : dateString.toISOString().split("T")[0];
    const [year, month, day] = dStr.split("-");
    const localDate = new Date(Number(year), Number(month) - 1, Number(day));
    return format(localDate, "do MMMM, yyyy");
  } catch (error) {
    return "Invalid Date";
  }
}

export function getSLA(
  startDate?: string | Date | null,
  endDate?: string | Date | null,
) {
  if (!startDate) return "";
  const start = new Date(startDate);
  if (isNaN(start.getTime())) return "";

  const end = endDate ? new Date(endDate) : new Date();
  if (isNaN(end.getTime())) return "";

  const diffInMs = end.getTime() - start.getTime();
  if (diffInMs < 0) return "0s";

  const diffInSecs = Math.floor(diffInMs / 1000);
  const diffInMins = Math.floor(diffInSecs / 60);
  const diffInHrs = Math.floor(diffInMins / 60);
  const diffInDays = Math.floor(diffInHrs / 24);

  if (diffInDays > 0) return `${diffInDays}d`;
  if (diffInHrs > 0) {
    const remainingMins = diffInMins % 60;
    return remainingMins > 0 ? `${diffInHrs}h ${remainingMins}m` : `${diffInHrs}h`;
  }
  if (diffInMins > 0) return `${diffInMins}m`;
  return `${diffInSecs}s`;
}
