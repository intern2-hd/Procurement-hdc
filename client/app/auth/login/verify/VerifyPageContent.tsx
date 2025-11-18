"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import Lottie from "lottie-react";
import loginAnimation from "@/public/user searching.json";

export default function VerifyPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const loginWithMagicLink = useStore((state) => state.loginWithMagicLink);
  const logout = useStore((state) => state.logout);

  const [error, setError] = useState<string | null>(null);
  const magicToken = searchParams.get("token");

  useEffect(() => {
    const verify = async () => {
      if (!magicToken) {
        toast.error("Invalid or missing verification token.");
        await logout();
        router.replace("/auth/login");
        return;
      }

      try {
        await loginWithMagicLink(magicToken);

        toast.success("Login successful!");

        // Wait for store to update
        const user = useStore.getState().user;
        const role = user?.role;

        console.log("User role:", role);

        // Role-based routing
        if (role === 6) return router.replace("/procurement/rfqs/vendor");
        if (role === 12) return router.replace("/procurement/process");

        // Default for other roles
        router.replace("/");
      } catch (err: any) {
        const msg = err?.message || "Verification failed.";
        setError(msg);
        toast.error(msg);

        await logout();
        router.replace("/auth/login");
      }
    };

    verify();
  }, [magicToken, loginWithMagicLink, logout, router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50">
      <div className="text-center">
        <Lottie
          animationData={loginAnimation}
          loop
          style={{ height: "150px", marginBottom: "20px" }}
        />

        <h1 className="text-2xl font-semibold text-gray-700">
          Verifying your login...
        </h1>

        {error && <p className="text-red-500 mt-4">Error: {error}</p>}

        <p className="text-gray-500 mt-2">
          Please wait while we securely log you in.
        </p>
      </div>
    </div>
  );
}
