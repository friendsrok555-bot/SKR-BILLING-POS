export type ColorThemeId =
  | 'vyapar_classic'
  | 'emerald_kirana'
  | 'royal_indigo'
  | 'saffron_mart'
  | 'ocean_teal'
  | 'plum_boutique'
  | 'daylight_light';

export interface ColorThemePalette {
  id: ColorThemeId;
  name: string;
  subtitle: string;
  isLightSidebar: boolean;
  canvasBg: string;
  bandBg: string;
  sidebarBg: string;
  sidebarBorder: string;
  sidebarText: string;
  sidebarMuted: string;
  sidebarActiveBg: string;
  sidebarActiveText: string;
  sidebarHoverBg: string;
  sidebarSubBorder: string;
  sidebarCardBg: string;
  sidebarInputBg: string;
  primary: string;
  primaryHover: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
}

export const COLOR_THEMES: ColorThemePalette[] = [
  {
    id: 'vyapar_classic',
    name: 'Classic Navy',
    subtitle: 'Deep navy sidebar · Crimson & Royal Blue',
    isLightSidebar: false,
    canvasBg: '#F1F5F9',
    bandBg: '#F8FAFC',
    sidebarBg: '#0F172A',
    sidebarBorder: 'rgba(255,255,255,0.10)',
    sidebarText: '#F8FAFC',
    sidebarMuted: '#94A3B8',
    sidebarActiveBg: 'rgba(255,255,255,0.15)',
    sidebarActiveText: '#FFFFFF',
    sidebarHoverBg: 'rgba(255,255,255,0.10)',
    sidebarSubBorder: 'rgba(255,255,255,0.12)',
    sidebarCardBg: 'rgba(255,255,255,0.06)',
    sidebarInputBg: 'rgba(255,255,255,0.10)',
    primary: '#DC2626',
    primaryHover: '#B91C1C',
    accent: '#2563EB',
    accentHover: '#1D4ED8',
    accentSoft: '#EFF6FF',
    accentBorder: '#BFDBFE',
  },
  {
    id: 'emerald_kirana',
    name: 'Emerald Kirana',
    subtitle: 'Forest green sidebar · Emerald & Teal',
    isLightSidebar: false,
    canvasBg: '#EFF5F2',
    bandBg: '#F6FAF8',
    sidebarBg: '#064E3B',
    sidebarBorder: 'rgba(255,255,255,0.12)',
    sidebarText: '#ECFDF5',
    sidebarMuted: '#A7F3D0',
    sidebarActiveBg: 'rgba(255,255,255,0.16)',
    sidebarActiveText: '#FFFFFF',
    sidebarHoverBg: 'rgba(255,255,255,0.10)',
    sidebarSubBorder: 'rgba(255,255,255,0.16)',
    sidebarCardBg: 'rgba(255,255,255,0.08)',
    sidebarInputBg: 'rgba(255,255,255,0.12)',
    primary: '#059669',
    primaryHover: '#047857',
    accent: '#0D9488',
    accentHover: '#0F766E',
    accentSoft: '#ECFDF5',
    accentBorder: '#A7F3D0',
  },
  {
    id: 'royal_indigo',
    name: 'Royal Indigo',
    subtitle: 'Midnight indigo sidebar · Indigo & Sky',
    isLightSidebar: false,
    canvasBg: '#F1F2FA',
    bandBg: '#F7F8FD',
    sidebarBg: '#1E1B4B',
    sidebarBorder: 'rgba(255,255,255,0.12)',
    sidebarText: '#EEF2FF',
    sidebarMuted: '#A5B4FC',
    sidebarActiveBg: 'rgba(255,255,255,0.16)',
    sidebarActiveText: '#FFFFFF',
    sidebarHoverBg: 'rgba(255,255,255,0.10)',
    sidebarSubBorder: 'rgba(255,255,255,0.16)',
    sidebarCardBg: 'rgba(255,255,255,0.08)',
    sidebarInputBg: 'rgba(255,255,255,0.11)',
    primary: '#4F46E5',
    primaryHover: '#4338CA',
    accent: '#0284C7',
    accentHover: '#0369A1',
    accentSoft: '#EEF2FF',
    accentBorder: '#C7D2FE',
  },
  {
    id: 'saffron_mart',
    name: 'Saffron Mart',
    subtitle: 'Warm charcoal sidebar · Saffron & Amber',
    isLightSidebar: false,
    canvasBg: '#F6F3EE',
    bandBg: '#FAF8F5',
    sidebarBg: '#1C1917',
    sidebarBorder: 'rgba(255,255,255,0.10)',
    sidebarText: '#FAFAF9',
    sidebarMuted: '#A8A29E',
    sidebarActiveBg: 'rgba(255,255,255,0.14)',
    sidebarActiveText: '#FFFFFF',
    sidebarHoverBg: 'rgba(255,255,255,0.09)',
    sidebarSubBorder: 'rgba(255,255,255,0.14)',
    sidebarCardBg: 'rgba(255,255,255,0.06)',
    sidebarInputBg: 'rgba(255,255,255,0.10)',
    primary: '#EA580C',
    primaryHover: '#C2410C',
    accent: '#D97706',
    accentHover: '#B45309',
    accentSoft: '#FFF7ED',
    accentBorder: '#FED7AA',
  },
  {
    id: 'ocean_teal',
    name: 'Ocean Teal',
    subtitle: 'Deep teal sidebar · Teal & Cobalt',
    isLightSidebar: false,
    canvasBg: '#EFF5F6',
    bandBg: '#F6FAFB',
    sidebarBg: '#134E4A',
    sidebarBorder: 'rgba(255,255,255,0.12)',
    sidebarText: '#F0FDFA',
    sidebarMuted: '#99F6E4',
    sidebarActiveBg: 'rgba(255,255,255,0.16)',
    sidebarActiveText: '#FFFFFF',
    sidebarHoverBg: 'rgba(255,255,255,0.10)',
    sidebarSubBorder: 'rgba(255,255,255,0.16)',
    sidebarCardBg: 'rgba(255,255,255,0.08)',
    sidebarInputBg: 'rgba(255,255,255,0.11)',
    primary: '#0F766E',
    primaryHover: '#115E59',
    accent: '#0369A1',
    accentHover: '#075985',
    accentSoft: '#F0FDFA',
    accentBorder: '#99F6E4',
  },
  {
    id: 'plum_boutique',
    name: 'Berry Plum',
    subtitle: 'Deep plum sidebar · Berry Rose & Violet',
    isLightSidebar: false,
    canvasBg: '#F6F1F7',
    bandBg: '#FAF7FB',
    sidebarBg: '#3B0764',
    sidebarBorder: 'rgba(255,255,255,0.12)',
    sidebarText: '#FAF5FF',
    sidebarMuted: '#D8B4FE',
    sidebarActiveBg: 'rgba(255,255,255,0.16)',
    sidebarActiveText: '#FFFFFF',
    sidebarHoverBg: 'rgba(255,255,255,0.10)',
    sidebarSubBorder: 'rgba(255,255,255,0.16)',
    sidebarCardBg: 'rgba(255,255,255,0.08)',
    sidebarInputBg: 'rgba(255,255,255,0.12)',
    primary: '#BE185D',
    primaryHover: '#9D174D',
    accent: '#7C3AED',
    accentHover: '#6D28D9',
    accentSoft: '#FDF2F8',
    accentBorder: '#FBCFE8',
  },
  {
    id: 'daylight_light',
    name: 'Clean Daylight',
    subtitle: 'Crisp white sidebar · Blue & Indigo',
    isLightSidebar: true,
    canvasBg: '#F4F7FB',
    bandBg: '#F8FAFC',
    sidebarBg: '#FFFFFF',
    sidebarBorder: '#E2E8F0',
    sidebarText: '#0F172A',
    sidebarMuted: '#64748B',
    sidebarActiveBg: '#EFF6FF',
    sidebarActiveText: '#1D4ED8',
    sidebarHoverBg: '#F1F5F9',
    sidebarSubBorder: '#E2E8F0',
    sidebarCardBg: '#F8FAFC',
    sidebarInputBg: '#F1F5F9',
    primary: '#2563EB',
    primaryHover: '#1D4ED8',
    accent: '#4F46E5',
    accentHover: '#4338CA',
    accentSoft: '#EFF6FF',
    accentBorder: '#BFDBFE',
  },
];

export const COLOR_THEME_STORAGE_KEY = 'kiranasetu_color_theme';
export const CUSTOM_ACCENT_STORAGE_KEY = 'kiranasetu_custom_accent';

export function getThemeById(id: string | null | undefined): ColorThemePalette {
  return COLOR_THEMES.find((t) => t.id === id) || COLOR_THEMES[0];
}

export function getContrastText(hexColor: string): '#FFFFFF' | '#0F172A' {
  const clean = hexColor.replace('#', '').trim();
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? '#0F172A' : '#FFFFFF';
}

export function hexToSoftTint(hexColor: string, alpha = 0.1): string {
  const clean = hexColor.replace('#', '').trim();
  if (clean.length !== 6) return 'rgba(37, 99, 235, 0.10)';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
