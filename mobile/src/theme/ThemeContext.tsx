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
}

const LIGHT: NeuPalette = {
  bg: "#eef0f4",
  surface: "#eef0f4",
  inset: "#e4e7ee",
  border: "#ffffff",
  shadow: "#c6ccd8",
  text: "#0f1115",
  textSecondary: "#4b5262",
  muted: "#646c7d",
  accent: "#111318",
  accentFg: "#ffffff",
};

const DARK: NeuPalette = {
  bg: "#121419",
  surface: "#171a21",
  inset: "#0d0f14",
  border: "#232833",
  shadow: "#06070a",
  text: "#f8fafc",
  textSecondary: "#cbd5e1",
  muted: "#9aa3b2",
  accent: "#f8fafc",
  accentFg: "#0f1115",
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
