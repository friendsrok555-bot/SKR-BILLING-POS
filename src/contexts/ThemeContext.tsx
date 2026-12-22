import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  COLOR_THEME_STORAGE_KEY,
  COLOR_THEMES,
  ColorThemeId,
  ColorThemePalette,
  CUSTOM_ACCENT_STORAGE_KEY,
  getContrastText,
  getThemeById,
  hexToSoftTint,
} from '../utils/colorThemes';

interface EffectiveTheme extends ColorThemePalette {
  primaryText: '#FFFFFF' | '#0F172A';
  accentText: '#FFFFFF' | '#0F172A';
  hasCustomAccent: boolean;
}

interface ThemeContextValue {
  themeId: ColorThemeId;
  customAccent: string | null;
  theme: EffectiveTheme;
  themes: ColorThemePalette[];
  setThemeId: (id: ColorThemeId) => void;
  setCustomAccent: (hex: string | null) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ColorThemeId>(() => {
    try {
      const saved = localStorage.getItem(COLOR_THEME_STORAGE_KEY);
      return getThemeById(saved).id;
    } catch {
      return 'vyapar_classic';
    }
  });

  const [customAccent, setCustomAccentState] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_ACCENT_STORAGE_KEY);
      return saved && /^#[0-9a-fA-F]{6}$/.test(saved) ? saved : null;
    } catch {
      return null;
    }
  });

  const setThemeId = (id: ColorThemeId) => {
    setThemeIdState(id);
    try {
      localStorage.setItem(COLOR_THEME_STORAGE_KEY, id);
    } catch {
      // ignore storage errors
    }
  };

  const setCustomAccent = (hex: string | null) => {
    const normalized = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : null;
    setCustomAccentState(normalized);
    try {
      if (normalized) {
        localStorage.setItem(CUSTOM_ACCENT_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(CUSTOM_ACCENT_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const theme: EffectiveTheme = useMemo(() => {
    const base = getThemeById(themeId);
    const activeAccent = customAccent || base.accent;
    return {
      ...base,
      accent: activeAccent,
      accentHover: customAccent ? activeAccent : base.accentHover,
      accentSoft: customAccent ? hexToSoftTint(activeAccent, 0.1) : base.accentSoft,
      accentBorder: customAccent ? hexToSoftTint(activeAccent, 0.35) : base.accentBorder,
      primaryText: getContrastText(base.primary),
      accentText: getContrastText(activeAccent),
      hasCustomAccent: Boolean(customAccent),
    };
  }, [themeId, customAccent]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme.id;
    root.style.setProperty('--ks-canvas', theme.canvasBg);
    root.style.setProperty('--ks-band', theme.bandBg);
    root.style.setProperty('--ks-sidebar', theme.sidebarBg);
    root.style.setProperty('--ks-sidebar-border', theme.sidebarBorder);
    root.style.setProperty('--ks-sidebar-text', theme.sidebarText);
    root.style.setProperty('--ks-sidebar-muted', theme.sidebarMuted);
    root.style.setProperty('--ks-sidebar-active-bg', theme.sidebarActiveBg);
    root.style.setProperty('--ks-sidebar-active-text', theme.sidebarActiveText);
    root.style.setProperty('--ks-sidebar-hover-bg', theme.sidebarHoverBg);
    root.style.setProperty('--ks-primary', theme.primary);
    root.style.setProperty('--ks-primary-hover', theme.primaryHover);
    root.style.setProperty('--ks-primary-text', theme.primaryText);
    root.style.setProperty('--ks-accent', theme.accent);
    root.style.setProperty('--ks-accent-hover', theme.accentHover);
    root.style.setProperty('--ks-accent-soft', theme.accentSoft);
    root.style.setProperty('--ks-accent-border', theme.accentBorder);
    root.style.setProperty('--ks-accent-text', theme.accentText);
    document.body.style.backgroundColor = theme.canvasBg;
  }, [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      customAccent,
      theme,
      themes: COLOR_THEMES,
      setThemeId,
      setCustomAccent,
    }),
    [themeId, customAccent, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useColorTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useColorTheme must be used inside ThemeProvider');
  }
  return ctx;
}
