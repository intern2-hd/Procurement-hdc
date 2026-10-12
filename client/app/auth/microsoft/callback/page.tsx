"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import useStore from "@/stores/authStore";

// Handles the Entra callback result and completes or rejects client sign-in.
export default function MicrosoftCallbackPage() {
  const router = useRouter();
  const loginWithMicrosoftCode = useStore(
    (state) => state.loginWithMicrosoftCode,
  );
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const error = params.get("error");
    const status = params.get("status");

    // Remove the temporary code from the address bar immediately.
    window.history.replaceState({}, document.title, window.location.pathname);

    // Handle pending access request
    if (status === "request_pending") {
      toast.info(
        "Your access request has been sent for review. Please try again later.",
      );
      router.replace("/auth/login");
      return;
    }

    if (status === "access_request_failed") {
      toast.error(
        "We couldn't submit your access request. Please try again or contact your administrator.",
      );
      router.replace("/auth/login");
      return;
    }

    if (status === "access_request_blocked") {
      toast.error(
        "Your access request was blocked. Please contact your administrator if you need access.",
      );
      router.replace("/auth/login");
      return;
    }

    // Handle blocked account
    if (status === "account_blocked") {
      toast.error(
        "Your account is not active. Please contact your administrator for assistance.",
      );
      router.replace("/auth/login");
      return;
    }

    if (!code) {
      toast.error(
        error === "account_not_authorized"
          ? "Your Procure account is not authorized for Microsoft sign-in."
          : "Microsoft sign-in failed. Please try again.",
      );
      router.replace("/auth/login");
      return;
    }

    void loginWithMicrosoftCode(code)
      .then(() => {
        const role = useStore.getState().user?.role;

        if (role === 12) {
          router.replace("/procurement/process");
        } else if (role === 13) {
          router.replace("/workers/workers_page");
        } else if (role === 14) {
          router.replace("/WarehouseQcPart");
        } else {
          router.replace("/");
        }
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error ? err.message : "Microsoft sign-in failed.";
        toast.error(message);
        router.replace("/auth/login");
      });
  }, [loginWithMicrosoftCode, router]);

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <p>Completing Microsoft sign-in…</p>
    </main>
  );
}
