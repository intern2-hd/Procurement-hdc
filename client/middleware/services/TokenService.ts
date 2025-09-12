import { jwtDecode, JwtPayload } from "jwt-decode";
import useStore from "@/stores/authStore";

export class TokenService {
  clearToken() {
    useStore.setState({ token: null });
  }

  getAuthorizationHeader() {
    const token = useStore.getState().token;
    return token ? `Bearer ${token}` : null;
  }

  set token(value: string | null | undefined) {
    useStore.setState({ token: value });
  }

  get token(): string | null {
    return useStore.getState().token;
  }
  isTokenValid(token?: string): boolean {
    const useToken = token || this.token;
    if (!useToken) {
      console.warn("No token found. Token is invalid");
      return false;
    }

    try {
      const decodedToken: JwtPayload = jwtDecode(useToken);
      const currentTime = Date.now() / 1000;
      const isExpired = (decodedToken.exp || 0) < currentTime;

      if (isExpired) {
        console.warn("Token is expired.");
        this.clearToken();
        return false;
      }

      return true;
    } catch (error) {
      console.error("Error decoding token:", error);
      this.clearToken();
      return false;
    }
  }

  isTokenInvalid(token?: string): boolean {
    return !this.isTokenValid(token);
  }
}

const tokenService = new TokenService();

export default tokenService;
