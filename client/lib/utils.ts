import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

import { format } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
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
