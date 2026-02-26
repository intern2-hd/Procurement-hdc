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
