import { createContext, useContext, useEffect, useState } from "react";
import { apiRequest, getAccessToken, setAccessToken } from "@/lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const token = getAccessToken();
        if (token) {
          try {
            const data = await apiRequest("/api/auth/me");
            if (active) setUser(data.user);
            return;
          } catch {
            setAccessToken("");
          }
        }
        const data = await apiRequest("/api/auth/refresh", { method: "POST", token: "" });
        if (!active) return;
        setAccessToken(data.accessToken);
        setUser(data.user);
      } catch {
        setAccessToken("");
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    restore();
    return () => {
      active = false;
    };
  }, []);

  async function login(email, password) {
    const data = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email, password },
      token: "",
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }

  async function signup(payload) {
    const data = await apiRequest("/api/auth/signup", {
      method: "POST",
      body: payload,
      token: "",
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // The local session is cleared even if the server call fails.
    }
    setAccessToken("");
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
