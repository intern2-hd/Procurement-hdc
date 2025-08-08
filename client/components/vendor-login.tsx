"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
  InputOTPSeparator,
} from "@/components/ui/input-otp";

export function OTPLoginForm({ className, ...props }: React.ComponentProps<"div">) {
  const router = useRouter();
  const loading = useStore((state) => state.loading);
  const sendOTP = useStore((state) => state.sendOTP);
  const verifyOTP = useStore((state) => state.verifyOTP);

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");

  const isPhone = (value: string) => {
    const phoneRegex = /^\d{8,}$/; // At least 8 digits
    return phoneRegex.test(value);
  };

  const handleSendOtp = async () => {
    if (!isPhone(phone)) {
      toast.error("Please enter a valid phone number (min 8 digits)");
      return;
    }
    try {
      await sendOTP(phone);
      toast.success("OTP sent successfully");
      setStep("otp");
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      toast.error(errorMessage);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length !== 6) {
      toast.error("Please enter a 6-digit OTP");
      return;
    }
    try {
      await verifyOTP(phone, otp);
      toast.success("Login successful!");
      router.push("/procurement/rfqs/vendor");
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      toast.error(errorMessage);
    }
  };

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader>
          <CardTitle>Vendor Login</CardTitle>
          <CardDescription />
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-6">
            {step === "phone" && (
              <div className="grid gap-3">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="Enter registered phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <Button
                  className="w-full"
                  onClick={handleSendOtp}
                  disabled={loading || !phone}
                >
                  {loading ? "Sending OTP..." : "Send OTP"}
                </Button>
              </div>
            )}

            {step === "otp" && (
              <div className="grid gap-3">
                <Label>Enter OTP</Label>
                <div className="flex items-center justify-center">
                  <InputOTP
                    maxLength={6}
                    pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
                    value={otp}
                    onChange={setOtp}
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} className="border-l border-border" />
                      <InputOTPSlot index={1} className="border-l border-border" />
                      <InputOTPSlot index={2} className="border-l border-border" />
                      <InputOTPSeparator />
                      <InputOTPSlot index={3} className="border-l border-border" />
                      <InputOTPSlot index={4} className="border-l border-border" />
                      <InputOTPSlot index={5} className="border-l border-border" />
                    </InputOTPGroup>
                  </InputOTP>
                </div>

                {/* Added expiration message */}
                <p className="text-sm text-muted-foreground text-center">
                  OTP will expire in 15 minutes.
                </p>

                <Button
                  className="w-full"
                  onClick={handleVerifyOtp}
                  disabled={loading || otp.length !== 6}
                >
                  {loading ? "Verifying..." : "Verify OTP"}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
