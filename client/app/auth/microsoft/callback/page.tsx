"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";

type SignInNotice = {
  title: string;
  message: string;
  kind: "pending" | "blocked" | "error";
};

// Handles the Entra callback result and completes or rejects client sign-in.
export default function MicrosoftCallbackPage() {
  const router = useRouter();
  const loginWithMicrosoftCode = useStore(
    (state) => state.loginWithMicrosoftCode,
  );
  const clearAuth = useStore((state) => state.clearAuth);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const error = params.get("error");
    const status = params.get("status");

    // A Microsoft callback starts a new authentication decision. Do not carry
    // a previously cached Procure session into this decision.
    clearAuth();

    const returnToLogin = (notice: SignInNotice) => {
      // Remove any cached Procure session before returning to the login page.
      clearAuth();
      sessionStorage.setItem("entra_access_notice", JSON.stringify(notice));
      router.replace("/auth/login");
    };

    // Remove the temporary code from the address bar immediately.
    window.history.replaceState({}, document.title, window.location.pathname);

    // Handle pending access request
    if (status === "request_pending") {
      returnToLogin(
        {
          kind: "pending",
          title: "Access request submitted",
          message:
            "Your Microsoft identity was verified, but you do not yet have a Procure account. Your access request is with the Super Admin for review. You can sign in after it is approved. Contact your administrator if you need an update.",
        },
      );
      return;
    }

    if (status === "access_request_failed") {
      returnToLogin(
        {
          kind: "error",
          title: "Request could not be submitted",
          message:
            "We could not submit your Procure access request. Please try again. If the problem continues, contact your administrator.",
        },
      );
      return;
    }

    if (status === "access_request_blocked") {
      returnToLogin(
        {
          kind: "blocked",
          title: "Access request declined",
          message:
            "Your request for Procure access was declined, so sign-in is unavailable. Contact your administrator if you believe this decision should be reviewed.",
        },
      );
      return;
    }

    // Handle blocked account
    if (status === "account_blocked") {
      returnToLogin(
        {
          kind: "blocked",
          title: "Procure account blocked",
          message:
            "Sign-in is disabled for this Procure account. Contact your administrator to review or restore access.",
        },
      );
      return;
    }

    if (!code) {
      returnToLogin(
        error === "account_not_authorized"
          ? {
              kind: "error",
              title: "Microsoft sign-in unavailable",
              message:
                "This account is not enabled for Microsoft sign-in. Vendor accounts should use the vendor sign-in method. Contact your administrator if you need help.",
            }
          : {
              kind: "error",
              title: "Microsoft sign-in failed",
              message:
                "We could not complete Microsoft sign-in. Please try again. If the problem continues, contact your administrator.",
            },
      );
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
      .catch(() => {
        returnToLogin({
          kind: "error",
          title: "Microsoft sign-in could not be completed",
          message:
            "Your sign-in could not be validated against an active Procure account. No session was created. Contact your administrator if you believe you should have access.",
        });
      });
  }, [clearAuth, loginWithMicrosoftCode, router]);

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <p>Completing Microsoft sign-in…</p>
    </main>
  );
}
