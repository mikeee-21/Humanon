import React, { createContext, useContext, useState } from "react";
import { ThemeMode } from "../api/types";

export interface NeuPalette {
  bg: string;
  surface: string;
  inset: string;
  border: string;
  shadow: string;
  text: string;
  textSecondary: string;
  muted: string;
  accent: string;
  accentFg: string;
  accentSoft: string;
  accentSoftBorder: string;
  accentSoftText: string;
}

const LIGHT: NeuPalette = {
  bg: "#f8fafc",
  surface: "#ffffff",
  inset: "#f1f5f9",
  border: "#e2e8f0",
  shadow: "#0f172a",
  text: "#0f172a",
  textSecondary: "#334155",
  muted: "#64748b",
  accent: "#047857",
  accentFg: "#ffffff",
  accentSoft: "#ecfdf5",
  accentSoftBorder: "#a7f3d0",
  accentSoftText: "#065f46",
};

const DARK: NeuPalette = {
  bg: "#0b1120",
  surface: "#0f172a",
  inset: "#1e293b",
  border: "#1e293b",
  shadow: "#000000",
  text: "#f8fafc",
  textSecondary: "#cbd5e1",
  muted: "#94a3b8",
  accent: "#059669",
  accentFg: "#ffffff",
  accentSoft: "rgba(6, 78, 59, 0.35)",
  accentSoftBorder: "rgba(52, 211, 153, 0.28)",
  accentSoftText: "#6ee7b7",
};

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  palette: NeuPalette;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => ThemeMode;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "light",
  isDark: false,
  palette: LIGHT,
  setMode: () => {},
  toggleMode: () => "dark",
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>("light");
  const isDark = mode === "dark";
  const palette = isDark ? DARK : LIGHT;

  const toggleMode = (): ThemeMode => {
    const next: ThemeMode = isDark ? "light" : "dark";
    setMode(next);
    return next;
  };

  return (
    <ThemeContext.Provider value={{ mode, isDark, palette, setMode, toggleMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
