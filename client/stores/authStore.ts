import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { UsersService } from "@/middleware"; // Ensure this path is correct
import tokenService from "@/middleware/services/TokenService"; // Ensure this path is correct

type User = {
  email?: string;
  id?: number;
  // password?: string; // Usually don't store password in state
  role?: number;
  // Add other relevant non-sensitive user fields if needed
};

type AuthStore = {
  user: User | null;
  loading: boolean;
  error: string | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<boolean>;
  validationToken: () => Promise<boolean>;
  sendOTP: (phone: string) => Promise<void>;
  verifyOTP: (phone: string, otp: string) => Promise<void>;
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
      token: null,
      loading: false, // Initial loading state is false
      error: null,

      login: async (email: string, password: string) => {
        set({ loading: true, error: null });
        try {
          const response = await UsersService.postUserLogin(email, password);
          // Assuming response contains token and potentially user data
          // It's often better to get user data from a separate profile endpoint
          // after successful login, or if login response includes it.
          const token = response?.token; // Make sure response structure matches

          tokenService.token = token; // If tokenService needs the token in memory
          set({
            token: token,
            // Set user data if available from login response, otherwise fetch separately
            // user: userData ? { email: userData.email, role: userData.user_role } : null,
            loading: false,
          });

          // Optional: After login, immediately validate token to get full user profile
          // This ensures the 'user' object in state is populated correctly
          // await get().validationToken(); // Call validationToken right after login
        } catch (error: any) {
          console.log("Login error:", error);
          const message =
            error.response?.message || error.message || "Login failed";
          set({
            error: message,
            loading: false,
            token: null,
            user: null,
          });
          // Re-throw or handle the error appropriately in the component
          throw new Error(message);
        }
      },

      logout: async (): Promise<boolean> => {
        tokenService.clearToken(); // If tokenService manages token separately
        // Persist middleware handles clearing the stored state automatically when set to null
        set({ token: null, user: null, error: null, loading: false });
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
          set({ error: message, loading: false, token: null, user: null });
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
            tokenService.clearToken();
            set({
              user: null,
              token: null,
              loading: false,
              error: "Invalid token",
            });
            return false;
          }

          // Call backend to validate the token
          const response = await UsersService.postUserCheckjwt();

          if (response && response?.email) {
            // Update user state with fresh data from backend
            set({
              user: { email: response.email, role: response.user_role },
              token: currentToken, // Keep the same token
              loading: false,
              error: null,
            });

            return true;
          } else {
            tokenService.clearToken();
            set({
              user: null,
              token: null,
              loading: false,
              error: "Token validation failed",
            });
            return false;
          }
        } catch (error: any) {
          console.error("Token validation API error:", error);
          const message =
            error.response?.message || error.message || "Token validation failed";
          tokenService.clearToken();
          set({ user: null, token: null, loading: false, error: message });
          return false;
        }
      },
      // Removed autoLogin as validationToken serves the purpose of checking on load
    }),
    {
      name: "auth-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ user: state.user, token: state.token }),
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
