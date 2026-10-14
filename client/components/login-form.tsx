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
import { UsersService } from "@/middleware";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type AccessNotice = {
    title: string;
    message: string;
    kind: "pending" | "blocked" | "error";
};

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
    const router = useRouter();
    const login = useStore((state) => state.login);
    const token = useStore((state) => state.token);
    const clearAuth = useStore((state) => state.clearAuth);
    // 💡 Add fetchUser (if needed) and user access from store
    // const fetchUser = useStore((state) => state.fetchUser); 
    // const userRole = useStore((state) => state.user?.role); 

    const [isLoading, setIsLoading] = useState(false);
    const [loginError, setLoginError] = useState<string | null>(null);
    const [accessNotice, setAccessNotice] = useState<AccessNotice | null>(null);
    const [loginMode, setLoginMode] = useState<"password" | "magicLink">("password");
    const [authRequest, setAuthRequest] = useState({
        identifier: "",
        password: "",
    });

    const identifierRef = useRef<HTMLInputElement>(null);
    const passwordRef = useRef<HTMLInputElement>(null);

    // Read the durable Entra result message after returning from Microsoft.
    useEffect(() => {
        const storedNotice = sessionStorage.getItem("entra_access_notice");
        if (!storedNotice) return;
        try {
            setAccessNotice(JSON.parse(storedNotice) as AccessNotice);
        } catch {
            sessionStorage.removeItem("entra_access_notice");
        }
    }, []);

    // Never route based only on a JWT in local storage. Validate it against the
    // current user row first; deleted or suspended users stay on the login page.
    useEffect(() => {
        if (!token) return;
        let cancelled = false;
        void useStore.getState().validationToken().then((valid) => {
            if (!cancelled && valid) router.replace("/");
        });
        return () => {
            cancelled = true;
        };
    }, [token, router]);

    // Focus and sync autofill values
    useEffect(() => {
        identifierRef.current?.focus();

        // Wait for browser autofill
        setTimeout(() => {
            const identifier = identifierRef.current?.value || "";
            const password = passwordRef.current?.value || "";
            if (identifier || password) {
                setAuthRequest({ identifier, password });
            }
        }, 100);
    }, []);

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setAuthRequest((prev) => ({ ...prev, [name]: value }));
        setLoginError(null);
    };

    const handlePasswordSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setIsLoading(true);
        setLoginError(null);

        try {
            // 1. Login (Sets the token in the store)
            await login(authRequest.identifier, authRequest.password);
            
            // 2. Validate Token
            const isValid = await useStore.getState().validationToken();
            
            if (isValid) {
                // 3. Fetch user data (UNCOMMENT if your login() does NOT fetch user details)
                // await useStore.getState().fetchUser(); 

                // 4. Get the role from the updated store state
                // This line ASSUMES your store holds the user object { id, role, ... }
                const role = useStore.getState().user?.role;
                
                // 5. Apply Role-Based Routing
                if (role === 12) {
                    router.replace("/procurement/process");
                }else if (role === 13) {
                // Redirecting to your new worker dashboard
                router.replace("/workers/workers_page");
                }else if(role == 14){
                    router.replace("/WarehouseQcPart")
                }
                
                else {
                    router.replace("/");
                }
            }
        } catch (err: any) {
            console.error("Login error:", err);
            const responseMessage =
                err?.body?.data?.message ??
                err?.body?.message ??
                err?.response?.data?.message ??
                err?.response?.message;
            const errorMessage =
                (typeof responseMessage === "string" && responseMessage) ||
                err?.message ||
                "An unknown login error occurred.";
            setLoginError(errorMessage);
        } finally {
            setIsLoading(false);
        }
    };

    const handleMagicLinkSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setIsLoading(true);

        try {
            const response = await UsersService.postRequestMagicLink(
                authRequest.identifier,
            );

            toast.success(response.message || "Magic link sent successfully");
        } catch (error: any) {
            console.error("Magic link error:", error);
            toast.error(
                error.message || "An error occurred while sending the magic link.",
            );
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className={cn("flex flex-col gap-6", className)} {...props}>
            <Card>
                <CardHeader>
                    <CardTitle>Login</CardTitle>
                    {/* ... (CardDescription is commented out) ... */}
                </CardHeader>
                <CardContent>
                    {loginError && (
                        <Alert variant="destructive" className="mb-4 text-center">
                            <AlertTitle className="text-center">Unable to sign in</AlertTitle>
                            <AlertDescription className="text-center">{loginError}</AlertDescription>
                        </Alert>
                    )}
                    {accessNotice && (
                        <Alert
                            variant={accessNotice.kind === "error" || accessNotice.kind === "blocked" ? "destructive" : "default"}
                            className="mb-4 text-left"
                        >
                            <AlertTitle>{accessNotice.title}</AlertTitle>
                            <AlertDescription>{accessNotice.message}</AlertDescription>
                        </Alert>
                    )}
                    <form
                        onSubmit={
                            loginMode === "password"
                                ? handlePasswordSubmit
                                : handleMagicLinkSubmit
                        }
                    >
                        <div className="flex flex-col gap-6">
                            <div className="grid gap-3">
                                <Label htmlFor="identifier">Email or Phone Number</Label>
                                <Input
                                    id="identifier"
                                    ref={identifierRef}
                                    type="text"
                                    name="identifier"
                                    placeholder="m@hairdramacompany.com or 9******59"
                                    required
                                    onChange={handleInputChange}
                                    value={authRequest.identifier}
                                />
                            </div>

                            {loginMode === "password" && (
                                <div className="grid gap-3">
                                    <Label htmlFor="password">Password</Label>
                                    <Input
                                        id="password"
                                        ref={passwordRef}
                                        type="password"
                                        name="password"
                                        required
                                        onChange={handleInputChange}
                                        value={authRequest.password}
                                    />
                                </div>
                            )}

                            <div className="flex flex-col gap-3">
                                <Button
                                    type="submit"
                                    className="w-full"
                                    disabled={
                                        isLoading ||
                                        !authRequest.identifier ||
                                        (loginMode === "password" && !authRequest.password)
                                    }
                                >
                                    {isLoading ? (
                                        <div className="flex justify-center items-center h-5">
                                            <Lottie
                                                animationData={loginAnimation}
                                                loop={true}
                                                style={{ height: "75px" }}
                                            />
                                        </div>
                                    ) : (
                                        <>
                                            <span>
                                                {loginMode === "password" ? "Login" : "Send Magic Link"}
                                            </span>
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
                                                className="ml-2 opacity-75"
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
                                <Button
                                    variant="link"
                                    type="button"
                                    onClick={() => {
                                        setLoginError(null);
                                        setLoginMode((prev) =>
                                            prev === "password" ? "magicLink" : "password",
                                        );
                                    }}
                                >
                                    {loginMode === "password"
                                        ? "Use Magic Link instead"
                                        : "Login with password instead"}
                                </Button>
                            </div>
                        </div>
                    </form>
                    <Button
                        type="button"
                        variant="outline"
                        className="mt-3 w-full"
                        onClick={() => {
                            // A new sign-in attempt should not leave an old session
                            // or an earlier request message visible.
                            clearAuth();
                            sessionStorage.removeItem("entra_access_notice");
                            setAccessNotice(null);
                            const apiBase = (
                                process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
                            ).replace(/\/$/, "");

                            window.location.assign(`${apiBase}/user/microsoft/login`);
                        }}
                    >
                        Sign in with Microsoft
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}
