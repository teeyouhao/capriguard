import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { apiGet, apiPost } from "../api";

export type UserRole = "owner" | "supervisor" | "viewer";

export interface AuthUser {
  username: string;
  role: UserRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  canEditGoat: boolean;
  canAcknowledge: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => ({ ok: false }),
  logout: async () => {},
  canEditGoat: false,
  canAcknowledge: false,
});

/** Session check on mount; cookie-based, so refreshes keep the session. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiGet<{ user: AuthUser }>("/auth/session")
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const d = await apiPost<{ user: AuthUser }>("/auth/login", { username, password });
      setUser(d.user);
      return { ok: true };
    } catch (err) {
      // Backend returns a generic message; surface it as-is.
      const msg = err instanceof Error && err.message.includes("401") ? "Invalid username or password" : "Sign-in failed. Please try again.";
      return { ok: false, error: msg };
    }
  }

  async function logout() {
    try { await apiPost("/auth/logout"); } catch { /* session may already be gone */ }
    setUser(null);
  }

  // Supervisor has full owner-level access by product decision; viewer is read-only.
  const canEditGoat = user?.role === "owner" || user?.role === "supervisor";
  const canAcknowledge = user?.role === "owner" || user?.role === "supervisor";

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, canEditGoat, canAcknowledge }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
