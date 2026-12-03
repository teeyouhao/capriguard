import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { apiGet, apiPost } from "../api";

export type UserRole = "owner" | "supervisor" | "viewer";
export type AppLanguage = "en" | "zh" | "ms";

export interface AuthUser {
  username: string;
  role: UserRole;
  language: AppLanguage;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string, language?: AppLanguage) => Promise<{ ok: boolean; error?: string }>;
  loginAsJudge: (language?: AppLanguage) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  canEditGoat: boolean;
  canAcknowledge: boolean;
  /** Saved preferred language, defaulting to English. */
  language: AppLanguage;
  setLanguage: (l: AppLanguage) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => ({ ok: false }),
  loginAsJudge: async () => ({ ok: false }),
  logout: async () => {},
  canEditGoat: false,
  canAcknowledge: false,
  language: "en",
  setLanguage: async () => {},
});

/** Session check on mount; cookie-based, so refreshes keep the session. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [language, setLanguageState] = useState<AppLanguage>("en");

  useEffect(() => {
    apiGet<{ user: AuthUser }>("/auth/session")
      .then((d) => {
        setUser(d.user);
        setLanguageState(d.user.language ?? "en");
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(username: string, password: string, chosen?: AppLanguage): Promise<{ ok: boolean; error?: string }> {
    try {
      const d = await apiPost<{ user: AuthUser }>("/auth/login", { username, password });
      setUser(d.user);
      // First-time language pick (defaults to en) is persisted on the account.
      const lang = chosen ?? "en";
      try {
        const u = await apiPost<{ language: AppLanguage }>("/auth/language", { language: lang });
        setLanguageState(u.language);
      } catch { setLanguageState(lang); }
      return { ok: true };
    } catch (err) {
      // Backend returns a generic message; surface it as-is.
      const msg = err instanceof Error && err.message.includes("401") ? "Invalid username or password" : "Sign-in failed. Please try again.";
      return { ok: false, error: msg };
    }
  }

  async function loginAsJudge(chosen?: AppLanguage): Promise<{ ok: boolean; error?: string }> {
    try {
      const d = await apiPost<{ user: AuthUser }>("/auth/judge-pass");
      setUser(d.user);
      const lang = chosen ?? "en";
      try {
        const u = await apiPost<{ language: AppLanguage }>("/auth/language", { language: lang });
        setLanguageState(u.language);
      } catch { setLanguageState(lang); }
      return { ok: true };
    } catch {
      return { ok: false, error: "Could not start Judge Showcase session." };
    }
  }

  async function setLanguage(l: AppLanguage): Promise<void> {
    setLanguageState(l);
    setUser((u) => (u ? { ...u, language: l } : u));
    try { await apiPost("/auth/language", { language: l }); } catch { /* keep local choice */ }
  }

  async function logout() {
    try { await apiPost("/auth/logout"); } catch { /* session may already be gone */ }
    setUser(null);
  }

  // Supervisor has full owner-level access by product decision; viewer is read-only.
  const canEditGoat = user?.role === "owner" || user?.role === "supervisor";
  const canAcknowledge = user?.role === "owner" || user?.role === "supervisor";

  return (
    <AuthContext.Provider value={{ user, loading, login, loginAsJudge, logout, canEditGoat, canAcknowledge, language, setLanguage }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
