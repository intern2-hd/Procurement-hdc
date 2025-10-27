import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import Lottie from "lottie-react";
import loginAnimation from "@/public/user searching.json";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useStore from "@/stores/authStore";
import { toast } from "sonner";

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
  const router = useRouter();
  const login = useStore((state) => state.login);
  const token = useStore((state) => state.token);
  const [isLoading, setIsLoading] = useState(false);
  const [authRequest, setAuthRequest] = useState({
    email: "",
    password: "",
  });

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (token) {
      router.push("/");
    }
  }, [token, router]);

  // Focus and sync autofill values
  useEffect(() => {
    emailRef.current?.focus();

    // Wait for browser autofill
    setTimeout(() => {
      const email = emailRef.current?.value || "";
      const password = passwordRef.current?.value || "";
      if (email || password) {
        setAuthRequest({ email, password });
      }
    }, 100);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setAuthRequest((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);

    try {
      await login(authRequest.email, authRequest.password);
      const isValid = await useStore.getState().validationToken();
      if (isValid) {
        router.push("/");
      }
    } catch (err) {
      toast.error(`Login failed: ${err}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader>
          <CardTitle>Login</CardTitle>
          <CardDescription />
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit}>
            <div className="flex flex-col gap-6">
              <div className="grid gap-3">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  ref={emailRef}
                  type="email"
                  name="email"
                  placeholder="m@hairdramacompany.com"
                  required
                  onChange={handleInputChange}
                />
              </div>
              <div className="grid gap-3">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  ref={passwordRef}
                  type="password"
                  name="password"
                  required
                  onChange={handleInputChange}
                />
              </div>
              <div className="flex flex-col gap-3">
                <Button
                  type="submit"
                  className="w-full"
                  disabled={
                    isLoading || !authRequest.email || !authRequest.password
                  }
                >
                  {isLoading ? (
                    // IF LOADING: Show the Lottie Animation
                    <div className="flex justify-center items-center h-5">
                      <Lottie
                        animationData={loginAnimation}
                        loop={true}
                        style={{ height: "75px" }} // Adjust height if needed
                      />
                    </div>
                  ) : (
                    // IF NOT LOADING: Show the "Login" text and a static icon
                    <>
                      <span>Login</span>
                      {/* This is the static "person" icon */}
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="ml-2 opacity-75" // Added slight fade
                      >
                        <path d="M10 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4" />
                        <path d="M17 16l4-4-4-4" />
                        <path d="M21 12H9" />
                        <path d="M15 21v-2a4 4 0 0 0-4-4H7" />
                        <circle cx="12" cy="7" r="2" />
                      </svg>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
