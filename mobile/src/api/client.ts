import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const ACCESS_KEY = "humanon_access_token";
const REFRESH_KEY = "humanon_refresh_token";

function resolveDefaultApiUrl(): string {
  if (Platform.OS === "web") {
    return "http://127.0.0.1:8000/api/v1";
  }
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).manifest?.debuggerHost;
  if (typeof hostUri === "string" && hostUri.length > 0) {
    const host = hostUri.split(":")[0];
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return `http://${host}:8000/api/v1`;
    }
  }
  return Platform.OS === "android"
    ? "http://10.0.2.2:8000/api/v1"
    : "http://127.0.0.1:8000/api/v1";
}

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || resolveDefaultApiUrl()).replace(/\/$/, "");

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveTokens(access: string, refresh: string) {
  await setItem(ACCESS_KEY, access);
  await setItem(REFRESH_KEY, refresh);
}

export async function clearTokens() {
  await deleteItem(ACCESS_KEY);
  await deleteItem(REFRESH_KEY);
}

export async function getAccessToken() {
  return getItem(ACCESS_KEY);
}

export async function getRefreshToken() {
  return getItem(REFRESH_KEY);
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refresh = await getRefreshToken();
    if (!refresh) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (!res.ok) {
        await clearTokens();
        return null;
      }
      const data = await res.json();
      if (data.access) {
        await setItem(ACCESS_KEY, data.access);
        if (data.refresh) await setItem(REFRESH_KEY, data.refresh);
        return data.access as string;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit & { isMultipart?: boolean; skipAuth?: boolean } = {}
): Promise<T> {
  const { isMultipart = false, skipAuth = false, headers = {}, ...rest } = options;
  const token = skipAuth ? null : await getAccessToken();

  const buildHeaders = (authToken: string | null): Record<string, string> => ({
    ...(isMultipart ? {} : { "Content-Type": "application/json" }),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(headers as Record<string, string>),
  });

  let response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...rest,
    headers: buildHeaders(token),
  });

  if (response.status === 401 && !skipAuth && !endpoint.startsWith("/auth/login")) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...rest,
        headers: buildHeaders(nextToken),
      });
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const firstFieldErr =
      typeof data === "object" && data
        ? Object.values(data).flat().find((v) => typeof v === "string")
        : null;
    throw new Error(data.error || data.detail || (firstFieldErr as string) || "Request failed");
  }
  return data as T;
}
