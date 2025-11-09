"use client";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import Lottie from "lottie-react";
import loginAnimation from "@/public/user searching.json";

export default function VerifyPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginWithMagicLink = useStore((state) => state.loginWithMagicLink);

  const magicToken = searchParams.get("token");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const verifyMagicToken = async () => {
      if (!magicToken) {
        toast.error("Invalid or missing verification token.");
        await useStore.getState().logout();
        router.push("/auth/login");
        return;
      }

      try {
        await loginWithMagicLink(magicToken);
        toast.success("Login successful!");

        const role = useStore.getState().user?.role;

        if (role === 6) {
          router.push("/procurement/rfqs/vendor");
        } else {
          router.push("/");
        }
      } catch (err: any) {
        setError(err.message || "An unknown error occurred.");
        toast.error(`Login failed: ${err.message}`);
        await useStore.getState().logout();
        router.push("/auth/login");
      }
    };

    verifyMagicToken();
  }, [magicToken, loginWithMagicLink, router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50">
      <div className="text-center">
        <Lottie
          animationData={loginAnimation}
          loop={true}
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
