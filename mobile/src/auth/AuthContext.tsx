import React, { createContext, useContext, useEffect, useState } from "react";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { apiRequest, clearTokens, getAccessToken, getRefreshToken, saveTokens } from "../api/client";
import { User } from "../api/types";
import { clearAllTaskReminders } from "../services/reminders";
import { useTheme } from "../theme/ThemeContext";

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
} catch {
  // Ignore on runtimes without notification handler support
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: Record<string, string>) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  refreshProfile: async () => {},
});

async function registerPushToken() {
  try {
    if (!Device.isDevice || Platform.OS === "web" || isExpoGo) return;
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      finalStatus = req.status;
    }
    if (finalStatus !== "granted") return;
    const tokenRes = await Notifications.getExpoPushTokenAsync();
    if (tokenRes?.data) {
      await apiRequest("/auth/push-token/", {
        method: "POST",
        body: JSON.stringify({
          expo_push_token: tokenRes.data,
          platform: Platform.OS === "ios" ? "ios" : "android",
        }),
      });
    }
  } catch {
    // Non-fatal in emulator or offline environments
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { setMode } = useTheme();

  const refreshProfile = async () => {
    try {
      const res = await apiRequest<{ data: User }>("/auth/profile/");
      setUser(res.data);
      if (res.data.theme) setMode(res.data.theme);
    } catch {
      await clearTokens();
      setUser(null);
    }
  };

  useEffect(() => {
    (async () => {
      const token = await getAccessToken();
      if (token) {
        await refreshProfile();
      }
      setLoading(false);
    })();
  }, []);

  const login = async (identifier: string, password: string) => {
    const res = await apiRequest<{ access: string; refresh: string; user: User }>("/auth/login/", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ identifier, password }),
    });
    await saveTokens(res.access, res.refresh);
    setUser(res.user);
    if (res.user.theme) setMode(res.user.theme);
    registerPushToken();
  };

  const register = async (payload: Record<string, string>) => {
    const res = await apiRequest<{ access: string; refresh: string; user: User }>("/auth/register/", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify(payload),
    });
    await saveTokens(res.access, res.refresh);
    setUser(res.user);
    registerPushToken();
  };

  const logout = async () => {
    try {
      const refresh = await getRefreshToken();
      await apiRequest("/auth/logout/", {
        method: "POST",
        body: JSON.stringify({ refresh }),
      });
    } catch {}
    await clearAllTaskReminders();
    await clearTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
