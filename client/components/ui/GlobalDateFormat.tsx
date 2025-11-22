export function formatDateGlobal(date: string | Date | null | undefined) {
  if (!date) return "N/A";

  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "N/A";

  const day = d.getDate().toString().padStart(2, "0");
  const monthShort = d.toLocaleString("en-US", { month: "short" });
  const year = d.getFullYear();

  return `${day} ${monthShort}, ${year}`; // example: 10-Oct-2025
}
