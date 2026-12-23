import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, SESSION_ENDED, tokenStore } from "../../lib/api";
import type { AuthUser, Envelope } from "../../types/api";

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  /** Why nobody is signed in, once somebody was. */
  ended: "expired" | "signed-out" | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Reads the signed-in person again, after they change their own details. */
  refresh: () => Promise<void>;
  /** For the interface only. The API decides every one of these itself. */
  can: { validate: boolean };
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(() => tokenStore.get() !== null);
  const [ended, setEnded] = useState<AuthState["ended"]>(null);

  // Restore the session on first paint if a token is present.
  useEffect(() => {
    if (!tokenStore.get()) return;

    api
      .get<Envelope<AuthUser>>("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    function onEnded() {
      setEnded("expired");
      setUser(null);
      queryClient.clear();
    }
    window.addEventListener(SESSION_ENDED, onEnded);
    return () => window.removeEventListener(SESSION_ENDED, onEnded);
  }, [queryClient]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      ended,
      login: async (email, password) => {
        const res = await api.post<Envelope<{ token: string; user: AuthUser }>>("/auth/login", { email, password });
        // Nothing the last person loaded may be shown to the next one.
        queryClient.clear();
        tokenStore.set(res.data.token);
        setEnded(null);
        setUser(res.data.user);
      },
      logout: async () => {
        try {
          await api.post("/auth/logout");
        } catch {
          // Signing out here must work even if the server cannot be told.
        } finally {
          tokenStore.clear();
          setEnded("signed-out");
          setUser(null);
          queryClient.clear();
        }
      },
      refresh: async () => setUser((await api.get<Envelope<AuthUser>>("/auth/me")).data),
      can: {
        // D1: the role is not enough. Only a TDPP with a current appointment validates.
        validate: user?.role === "TDPP" && user.validates_faculties.length > 0,
      },
    }),
    [user, loading, ended, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
