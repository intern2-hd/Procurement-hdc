"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const BANNER_DISMISSED_KEY = "pwa-install-banner-dismissed";
const BANNER_LAST_SHOWN_KEY = "pwa-install-banner-last-shown";

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isAnimatingOut, setIsAnimatingOut] = useState(false);

  useEffect(() => {
    // Don't show if already running as installed PWA
    if (window.matchMedia("(display-mode: standalone)").matches) {
      setIsInstalled(true);
      return;
    }

    // Don't show if user dismissed it forever
    if (localStorage.getItem(BANNER_DISMISSED_KEY)) return;

    // Don't show if it was already shown in the last 24 hours (across any tab)
    const lastShown = localStorage.getItem(BANNER_LAST_SHOWN_KEY);
    if (lastShown) {
      const hoursSinceShown = (Date.now() - parseInt(lastShown)) / (1000 * 60 * 60);
      if (hoursSinceShown < 24) return;
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      // Small delay for a smooth entrance animation
      setTimeout(() => {
        setIsVisible(true);
        localStorage.setItem(BANNER_LAST_SHOWN_KEY, Date.now().toString());
      }, 800);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      dismiss();
    }
    setDeferredPrompt(null);
  };

  const dismiss = () => {
    setIsAnimatingOut(true);
    localStorage.setItem(BANNER_DISMISSED_KEY, "true");
    setTimeout(() => setIsVisible(false), 300);
  };

  const pathname = usePathname();
  if (!isVisible || isInstalled || pathname?.startsWith("/vendor-terms")) return null;

  return (
    <div
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm px-4 transition-all duration-300 ease-out ${
        isAnimatingOut
          ? "opacity-0 translate-y-6"
          : "opacity-100 translate-y-0"
      }`}
      style={{ willChange: "transform, opacity" }}
      role="banner"
      aria-label="Install Hair Drama app"
    >
      <div
        className="relative flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl border"
        style={{
          background: "rgba(255,255,255,0.97)",
          borderColor: "rgba(124,58,237,0.15)",
          boxShadow:
            "0 20px 60px rgba(124,58,237,0.18), 0 4px 16px rgba(0,0,0,0.1)",
        }}
      >
        {/* App Icon */}
        <div
          className="flex-shrink-0 w-11 h-11 rounded-xl overflow-hidden shadow-md"
          style={{
            background: "linear-gradient(135deg, #7C3AED 0%, #EC4899 100%)",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icon-512.png"
            alt="Hair Drama"
            className="w-full h-full object-cover"
          />
        </div>

        {/* Text */}
        <div className="flex-1 min-w-0">
          <p
            className="text-sm font-semibold leading-tight truncate"
            style={{ color: "#1a1a2e" }}
          >
            Install Hair Drama
          </p>
          <p className="text-xs leading-tight mt-0.5" style={{ color: "#6b7280" }}>
            Add to your home screen for quick access
          </p>
        </div>

        {/* Install Button */}
        <button
          id="pwa-install-btn"
          onClick={handleInstall}
          className="flex-shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white transition-all duration-150 hover:scale-105 active:scale-95"
          style={{
            background: "linear-gradient(135deg, #7C3AED 0%, #9333EA 100%)",
            boxShadow: "0 2px 8px rgba(124,58,237,0.4)",
          }}
        >
          <Download className="w-3.5 h-3.5" />
          Install
        </button>

        {/* Dismiss X */}
        <button
          id="pwa-banner-dismiss-btn"
          onClick={dismiss}
          className="flex-shrink-0 ml-1 w-6 h-6 flex items-center justify-center rounded-full transition-colors hover:bg-gray-100 active:bg-gray-200"
          aria-label="Dismiss install banner"
        >
          <X className="w-3.5 h-3.5 text-gray-400" />
        </button>
      </div>
    </div>
  );
}
