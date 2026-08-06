import { useState, useEffect } from "react";

const CLIPBOARD_KEY = "hdc_procurement_clipboard";

export interface ClipboardItem {
  pr_line_item_id: number;
}

export interface ClipboardData {
  targetType: "rfq" | "mr";
  sourcePrId: number;
  copiedAt: string;
  items: ClipboardItem[];
}

export function copyToClipboard(
  targetType: "rfq" | "mr",
  sourcePrId: number,
  items: ClipboardItem[],
): void {
  const data: ClipboardData = {
    targetType,
    sourcePrId,
    copiedAt: new Date().toISOString(),
    items,
  };
  localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(data));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("clipboard_updated"));
  }
}

export function getClipboard(): ClipboardData | null {
  const dataStr = localStorage.getItem(CLIPBOARD_KEY);
  if (!dataStr) return null;
  try {
    return JSON.parse(dataStr) as ClipboardData;
  } catch (err) {
    console.error("Failed to parse procurement clipboard", err);
    return null;
  }
}

export function clearClipboard(): void {
  localStorage.removeItem(CLIPBOARD_KEY);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("clipboard_updated"));
  }
}

export function hasClipboard(type?: "rfq" | "mr"): boolean {
  const data = getClipboard();
  if (!data) return false;
  if (type && data.targetType !== type) return false;
  return true;
}

export function useClipboard(type?: "rfq" | "mr") {
  const [clipboardExists, setClipboardExists] = useState(false);
  const [clipboardData, setClipboardData] = useState<ClipboardData | null>(null);

  useEffect(() => {
    const checkClipboard = () => {
      const data = getClipboard();
      setClipboardData(data);
      if (!data) {
        setClipboardExists(false);
      } else if (type && data.targetType !== type) {
        setClipboardExists(false);
      } else {
        setClipboardExists(true);
      }
    };

    checkClipboard();

    // Listen for storage events (when clipboard is updated in another tab)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === CLIPBOARD_KEY) {
        checkClipboard();
      }
    };

    // Also dispatch a custom event when copying from the SAME tab
    const handleLocalUpdate = () => checkClipboard();

    window.addEventListener("storage", handleStorage);
    window.addEventListener("clipboard_updated", handleLocalUpdate);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("clipboard_updated", handleLocalUpdate);
    };
  }, [type]);

  return { clipboardExists, clipboardData };
}
