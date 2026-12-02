// src/theme/colors.js
import { Platform } from 'react-native';

export const FONTS = {
  display: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    web: 'Georgia, "Times New Roman", serif',
  }),
  sans: Platform.select({
    web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    default: undefined,
  }),
};

export const COLORS = {
  primary: '#3E0F8D',           // Deep Royal Plum
  primaryDark: '#28095D',       // Deeper Indigo-Plum
  primaryLight: '#EFEAF9',      // Soft Lavender Wash
  primarySoft: '#F8F5FD',       // Whisper Lavender Tint
  primaryBorder: '#E1D6F5',     // Hairline Lavender Border
  primaryBorderStrong: '#C5B0EC',

  background: '#FAF9FC',        // Warm Alabaster Canvas
  surface: '#FFFFFF',           // Pure Porcelain Card
  surfaceAlt: '#F4F1FA',        // Subtle Tinted Well
  border: '#E6E0F1',            // Crisp Hairline Divider
  borderLight: '#F1ECF8',       // Ultra-Soft Divider

  textPrimary: '#181126',       // Deep Espresso-Plum Ink
  textSecondary: '#625875',     // Muted Slate-Plum
  textLight: '#978DA9',         // Whisper Placeholder
  textWhite: '#FFFFFF',

  accent: '#6D3CC4',            // Luminous Royal Violet
  gold: '#B68A4A',              // Champagne Gold Accent
  danger: '#C93434',            // Refined Crimson
  dangerLight: '#FDECEC',
  success: '#138A63',           // Botanical Emerald
  successLight: '#EAF7F1',
  info: '#2E66D4',              // Sapphire
  infoLight: '#ECF3FE',

  // Status mapping
  status: {
    pending: {
      bg: '#FDF6E4',
      text: '#9B5D0E',
      border: '#F5DFAA',
      label: 'Pending',
      icon: 'time-outline',
    },
    cooking: {
      bg: '#EEF4FE',
      text: '#1E4DB7',
      border: '#C8DCFB',
      label: 'Cooking',
      icon: 'flame-outline',
    },
    completed: {
      bg: '#EAF7F1',
      text: '#0F6F4E',
      border: '#B3E6D1',
      label: 'Ready',
      icon: 'checkmark-circle-outline',
    },
    delivered: {
      bg: '#F3F2F6',
      text: '#524B63',
      border: '#E2DFEA',
      label: 'Delivered',
      icon: 'bag-check-outline',
    },
    cancelled: {
      bg: '#FDECEC',
      text: '#B42323',
      border: '#F9C9C9',
      label: 'Cancelled',
      icon: 'close-circle-outline',
    },
  },

  veg: '#16A34A',
  nonVeg: '#C93434',
};

export const SHADOWS = {
  sm: {
    shadowColor: '#181126',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  md: {
    shadowColor: '#181126',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 16,
    elevation: 3,
  },
  lg: {
    shadowColor: '#181126',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.10,
    shadowRadius: 24,
    elevation: 6,
  },
};
