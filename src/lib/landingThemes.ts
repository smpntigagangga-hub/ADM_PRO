import type { LandingThemeKey } from '../types/domain';

export interface LandingThemeStyle {
  readonly label: string;
  readonly gradientClass: string;
  readonly primaryButtonClass: string;
  readonly swatchClass: string;
}

export const LANDING_THEMES: Record<LandingThemeKey, LandingThemeStyle> = {
  ocean: {
    label: 'Biru Laut & Toska',
    gradientClass: 'from-sky-600 via-teal-600 to-emerald-600',
    primaryButtonClass: 'bg-sky-600 hover:bg-sky-700',
    swatchClass: 'bg-gradient-to-r from-sky-600 to-emerald-600',
  },
  indigo: {
    label: 'Indigo & Biru Tua',
    gradientClass: 'from-indigo-700 via-blue-700 to-sky-600',
    primaryButtonClass: 'bg-indigo-600 hover:bg-indigo-700',
    swatchClass: 'bg-gradient-to-r from-indigo-700 to-sky-600',
  },
  emerald: {
    label: 'Hijau Zamrud',
    gradientClass: 'from-emerald-700 via-teal-600 to-lime-600',
    primaryButtonClass: 'bg-emerald-600 hover:bg-emerald-700',
    swatchClass: 'bg-gradient-to-r from-emerald-700 to-lime-600',
  },
  sunset: {
    label: 'Hangat Amber & Koral',
    gradientClass: 'from-amber-600 via-orange-600 to-rose-600',
    primaryButtonClass: 'bg-orange-600 hover:bg-orange-700',
    swatchClass: 'bg-gradient-to-r from-amber-600 to-rose-600',
  },
};

export const LANDING_THEME_KEYS: readonly LandingThemeKey[] = [
  'ocean',
  'indigo',
  'emerald',
  'sunset',
];
