import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { UsersService } from "@/middleware"; // Ensure this path is correct
import tokenService from "@/middleware/services/TokenService"; // Ensure this path is correct
import { exchangeMicrosoftLoginCode } from "../middleware/services/EntraAuthService";
type User = {
  email?: string;
  id?: number;
  role?: number;
  location?: string;
  status?: string;
  is_super_admin?: boolean;
};

type AuthStore = {
  user: User | null;
  selectedLocation: string | null;
  setSelectedLocation: (location: string) => void;
  loading: boolean;
  error: string | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<boolean>;
  validationToken: () => Promise<boolean>;
  sendOTP: (phone: string) => Promise<void>;
  verifyOTP: (phone: string, otp: string) => Promise<void>;
  loginWithToken: (token: string) => Promise<void>;
  loginWithMagicLink: (magicToken: string) => Promise<void>;
  clearAuth: () => void;
  loginWithMicrosoftCode: (code: string) => Promise<void>;
};

interface StoreState {
  validationToken: () => Promise<boolean>;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
}

const useStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      // Set initial state to null.
      // Persist middleware will overwrite these with stored values on the client.
      user: null,
      selectedLocation: null,
      setSelectedLocation: (location: string) => set({ selectedLocation: location }),
      token: null,
      loading: false, // Initial loading state is false
      error: null,

      login: async (email: string, password: string) => {
        set({ loading: true, error: null });
        try {
          const response = await UsersService.postUserLogin(email, password);
          const token = response?.token;

          if (!token) {
            throw new Error("Token not received after login.");
          }

          tokenService.token = token;
          set({
            token: token,
            // Keep loading: true while we wait for validationToken
          });

          // 💡 CRITICAL FIX: Await validationToken to fetch user profile and role
          const isValid = await get().validationToken(); // <-- ADDED AWAIT AND CALL

          if (!isValid) {
            // If validation fails even after getting a token, treat as a login failure
            throw new Error("User profile validation failed after login.");
          }

          // Only set loading to false AFTER validation is complete
          set({ loading: false });
        } catch (error: any) {
          console.log("Login error:", error);
          const responseMessage =
            error?.body?.data?.message ??
            error?.body?.message ??
            error?.response?.data?.message ??
            error?.response?.message;
          const message =
            (typeof responseMessage === "string" && responseMessage) ||
            error?.message ||
            "Login failed";
          get().clearAuth();
          set({ error: message, loading: false });
          throw new Error(message);
        }
      },

      clearAuth: () => {
        // Immediately clear the persisted state from localStorage.
        localStorage.removeItem("auth-storage");
        // Clear the token from the tokenService.
        tokenService.clearToken();
        // Clear the state in memory.
        set({ user: null, token: null, error: null, loading: false });
      },

      logout: async (): Promise<boolean> => {
        get().clearAuth();
        console.log("Logged out, state cleared.");
        return true;
      },

      sendOTP: async (phone: string) => {
        set({ loading: true, error: null });
        try {
          await UsersService.postSendOTP(phone);
          console.log("OTP sent successfully.");
          set({ loading: false });
        } catch (error: any) {
          console.error("Send OTP error:", error);
          const message =
            error.response?.message || error.message || "Failed to send OTP";
          set({ error: message, loading: false });
          throw new Error(message);
        }
      },

      verifyOTP: async (phone: string, otp: string) => {
        set({ loading: true, error: null });
        try {
          const response = await UsersService.postOTPLogin(phone, otp);
          const token = response?.token;

          if (!token) {
            throw new Error("Token not received after OTP verification.");
          }

          tokenService.token = token;
          set({ token, loading: false });

          // Immediately validate and populate user data
          await get().validationToken();
        } catch (error: any) {
          console.error("Verify OTP error:", error);
          const message =
            error.response?.message || error.message || "OTP verification failed";
          get().clearAuth();
          set({ error: message, loading: false });
          throw new Error(message);
        }
      },

      loginWithMagicLink: async (magicToken: string) => {
        set({ loading: true, error: null });
        try {
          // Exchange the magic link token for a real session JWT
          const response = await UsersService.postVerifyMagicLink(magicToken);
          const sessionToken = response?.token;

          if (!sessionToken) {
            throw new Error("Failed to get session from magic link.");
          }

          // Now, log in using the obtained session token
          tokenService.token = sessionToken;
          set({ token: sessionToken });

          // Validate the new token and fetch user data
          const isValid = await get().validationToken();
          if (!isValid) {
            throw new Error("The new session could not be validated.");
          }

          set({ loading: false });
        } catch (error: any) {
          const message = error.message || "Magic link verification failed.";
          get().clearAuth();
          set({ error: message, loading: false });
          throw new Error(message);
        }
      },

      // Exchanges the Entra handoff code, then validates and stores the Procure session.
      loginWithMicrosoftCode: async (code: string) => {
        set({ loading: true, error: null });

        try {
          if (!code) {
            throw new Error("Microsoft login code is missing.");
          }

          const token = await exchangeMicrosoftLoginCode(code);
          tokenService.token = token;
          set({ token });

          const isValid = await get().validationToken();
          if (!isValid) {
            throw new Error("Microsoft login session could not be validated.");
          }

          set({ loading: false });
        } catch (error: any) {
          const message = error?.message || "Microsoft login failed.";
          get().clearAuth();
          set({ error: message, loading: false });
          throw new Error(message);
        }
      },
      loginWithToken: async (token: string) => {
        set({ loading: true, error: null });
        if (!token) {
          set({ loading: false, error: "No token provided." });
          return;
        }
        tokenService.token = token;
        set({ token: token });
        try {
          const isValid = await get().validationToken();
          if (!isValid) {
            throw new Error("Session could not be validated.");
          }
          set({ loading: false });
        } catch (error: any) {
          const message = error.message || "Failed to login with token.";
          get().clearAuth();
          set({ error: message, loading: false });
          throw new Error(message);
        }
      },

      validationToken: async (): Promise<boolean> => {
        // Renamed from autoLogin - this seems more descriptive
        // This function checks the token stored in state (hydrated by persist)
        const currentToken = get().token; // Get token from state
        if (!currentToken) {
          console.log("Validation check: No token found in state.");
          set({ user: null, token: null, loading: false, error: null }); // Clear state if no token
          return false;
        }

        set({ loading: true, error: null }); // Set loading true for validation call

        try {
          // Check if the token format is valid locally first (optional but fast)
          if (!tokenService.isTokenValid(currentToken)) {
            // Assuming isTokenValid takes token
            console.log("Validation check: Token format invalid (local check).");
            get().clearAuth();
            set({
              loading: false,
              error: "Invalid token",
            });
            return false;
          }

          // Keep the request bound to the token being validated. An Entra
          // callback may replace or clear auth while this request is in flight.
          tokenService.token = currentToken;

          // Call backend to validate the token
          const response = (await UsersService.postUserCheckjwt()) as {
            id?: number;
            email?: string;
            role?: number;
            user_role?: number;
            location?: string;
            status?: string;
            is_super_admin?: boolean;
          };

          if (get().token !== currentToken) {
            return false;
          }

          if (response && response?.email) {
            // Update user state with fresh data from backend
            set({
              user: {
                id: response.id,
                email: response.email,
                role: response.role ?? response.user_role,
                location: response.location,
                status: response.status,
                is_super_admin: response.is_super_admin,
              },
              selectedLocation: get().selectedLocation || response.location || "Ahmedabad",
              token: currentToken, // Keep the same token
              loading: false,
              error: null,
            });

            console.log("JWT validation response:", response);

            return true;
          } else {
            get().clearAuth();
            set({
              loading: false,
              error: "Token validation failed",
            });
            return false;
          }
        } catch (error: any) {
          if (get().token !== currentToken) {
            return false;
          }
          console.error("Token validation API error:", error);
          const message =
            error.response?.message || error.message || "Token validation failed";
          get().clearAuth();
          set({ loading: false, error: message });
          return false;
        }
      },
      // Removed autoLogin as validationToken serves the purpose of checking on load
    }),
    {
      name: "auth-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ user: state.user, token: state.token, selectedLocation: state.selectedLocation }),
      // Optional: Add onRehydrateStorage callback for actions after hydration
      onRehydrateStorage: () => {
        return (state, error) => {
          if (error) {
            console.error("Failed to rehydrate state from localStorage:", error);
          } else if (state?.token) {
            // Automatically validate the token once it's loaded from storage
            // Use setTimeout to avoid issues with calling set during hydration
            setTimeout(() => state?.validationToken(), 0);
          } else {
            console.log("State rehydrated. No token found.");
          }
        };
      },
    },
  ),
);

export default useStore;
