import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const lightTheme = {
  bg: '#f2f2f7',
  panel: 'rgba(246,246,250,0.82)',
  card: '#ffffff',
  cardAlt: '#f2f2f7',
  sunken: 'rgba(118,118,128,0.12)',
  border: 'rgba(60,60,67,0.16)',
  sep: 'rgba(60,60,67,0.29)',
  text: '#000000',
  muted: 'rgba(60,60,67,0.6)',
  accent: '#007aff',
  accent2: '#1a8cff',
  accentText: '#ffffff',
  bubble: '#007aff',
  bubbleInk: '#ffffff',
  ok: '#34c759',
  warn: '#ff9500',
  danger: '#ff3b30',
  indigo: '#5856d6',
  purple: '#af52de',
  pink: '#ff2d55',
  teal: '#30b0c7',
  gray: '#8e8e93',
  glassBg: 'rgba(255,255,255,0.74)',
  glassBorder: 'rgba(0,0,0,0.08)',
  radius: 22,
  space: 12,
};

export const darkTheme = {
  bg: '#000000',
  panel: 'rgba(22,22,24,0.78)',
  card: '#1c1c1e',
  cardAlt: '#2c2c2e',
  sunken: 'rgba(118,118,128,0.24)',
  border: 'rgba(84,84,88,0.5)',
  sep: 'rgba(84,84,88,0.65)',
  text: '#ffffff',
  muted: 'rgba(235,235,245,0.6)',
  accent: '#0a84ff',
  accent2: '#2b95ff',
  accentText: '#ffffff',
  bubble: '#0a84ff',
  bubbleInk: '#ffffff',
  ok: '#30d158',
  warn: '#ff9f0a',
  danger: '#ff453a',
  indigo: '#5e5ce6',
  purple: '#bf5af2',
  pink: '#ff375f',
  teal: '#40c8e0',
  gray: '#8e8e93',
  glassBg: 'rgba(38,38,42,0.78)',
  glassBorder: 'rgba(255,255,255,0.14)',
  radius: 22,
  space: 12,
};

export type ThemeColors = typeof darkTheme;
export type Theme = ThemeColors;
export type ThemeMode = 'system' | 'light' | 'dark';

export type ThemeContextValue = ThemeColors & {
  isDark: boolean;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
};

// Mantido para compatibilidade com telas ainda não migradas para useTheme().
export const theme: Theme = darkTheme;

const MODE_STORAGE_KEY = 'acp_theme_mode';

const isThemeMode = (v: unknown): v is ThemeMode =>
  v === 'system' || v === 'light' || v === 'dark';

const defaultValue: ThemeContextValue = {
  ...darkTheme,
  isDark: true,
  mode: 'system',
  setMode: () => {},
};

const ThemeContext = createContext<ThemeContextValue>(defaultValue);

async function readStoredMode(): Promise<ThemeMode | null> {
  try {
    if (Platform.OS === 'web') {
      const v = globalThis.localStorage?.getItem(MODE_STORAGE_KEY);
      return isThemeMode(v) ? v : null;
    }
    const v = await AsyncStorage.getItem(MODE_STORAGE_KEY);
    return isThemeMode(v) ? v : null;
  } catch {
    return null;
  }
}

async function writeStoredMode(mode: ThemeMode): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(MODE_STORAGE_KEY, mode);
      return;
    }
    await AsyncStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // ignora falha de persistência
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');

  useEffect(() => {
    let active = true;
    readStoredMode().then((saved) => {
      if (active && saved) setModeState(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void writeStoredMode(next);
  }, []);

  const isDark = mode === 'dark' ? true : mode === 'light' ? false : systemScheme === 'dark';

  const value = useMemo<ThemeContextValue>(() => {
    const colors = isDark ? darkTheme : lightTheme;
    return { ...colors, isDark, mode, setMode };
  }, [isDark, mode, setMode]);

  return React.createElement(ThemeContext.Provider, { value }, children);
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
