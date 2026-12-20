// src/theme/colors.js
import { Platform } from 'react-native';

export const FONTS = {
  display: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    web: 'Georgia, "Times New Roman", serif',
  }),
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    web: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif',
    default: undefined,
  }),
};

// SF Pro-inspired HIG type hierarchy (pt) for 390px mobile viewports
export const TYPE = {
  largeTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  title1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  title2: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  title3: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  headline: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
  },
  subhead: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
  },
  footnote: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
};

// Concentric radius helper: outerRadius = innerRadius + padding
export const concentricRadius = (innerRadius, padding) => innerRadius + padding;

export const COLORS = {
  primary: '#3E0F8D',           // Deep Royal Plum
  primaryDark: '#28095D',       // Deeper Indigo-Plum
  primaryLight: '#EFEAF9',      // Soft Lavender Wash
  primarySoft: '#F8F5FD',       // Whisper Lavender Tint
  primaryBorder: '#E1D6F5',     // Hairline Lavender Border
  primaryBorderStrong: '#C5B0EC',

  background: '#F6F4FA',        // Alabaster Studio Canvas
  surface: '#FFFFFF',           // Crisp Elevated Card Surface
  surfaceAlt: '#F1EDF8',        // Subtle Tinted Well
  border: '#E4DDF0',            // Hairline Divider
  borderLight: '#EFEAF7',       // Ultra-Soft Divider

  textPrimary: '#170E26',       // Deep Espresso-Plum Ink
  textSecondary: '#5F5573',     // Muted Slate-Plum
  textLight: '#8F84A3',         // Quiet Secondary Label
  disabled: '#BEAECF',          // Muted Disabled State
  textWhite: '#FFFFFF',

  accent: '#6D3CC4',            // Luminous Royal Violet
  gold: '#B68A4A',              // Champagne Gold Accent
  goldLight: '#F9F3E8',         // Soft Champagne Mist
  danger: '#C93434',            // Refined Crimson
  dangerLight: '#FDECEC',
  dangerBorder: '#F9C9C9',
  success: '#12825C',           // Botanical Emerald
  successLight: '#EAF7F1',
  successBorder: '#B3E6D1',
  warning: '#B45309',           // Warm Amber
  warningLight: '#FDF6E4',
  info: '#2E66D4',              // Sapphire
  infoLight: '#ECF3FE',
  rose: '#E11D48',
  roseText: '#BE123C',
  roseLight: '#FFF1F2',

  ambientPurple: 'rgba(109, 60, 196, 0.16)',
  ambientGold: 'rgba(182, 138, 74, 0.12)',

  // Liquid Glass Material Tokens (for floating navigation & chrome only)
  glass: {
    lightTintBg: 'rgba(255, 255, 255, 0.28)',
    chromeTintBg: 'rgba(248, 246, 252, 0.72)',
    modalTintBg: '#FAF8FD',
    darkTintBg: 'rgba(42, 14, 96, 0.62)',
    solidLightBg: '#FFFFFF',
    solidDarkBg: '#2B0D66',
    outerBorderLight: 'rgba(62, 15, 141, 0.10)',
    outerBorderDark: 'rgba(255, 255, 255, 0.22)',
    innerRimLight: 'rgba(255, 255, 255, 0.58)',
    innerRimDark: 'rgba(255, 255, 255, 0.18)',
    pillHighlight: 'rgba(62, 15, 141, 0.14)',
    scrim: 'rgba(18, 10, 32, 0.42)',
  },

  // Status mapping
  status: {
    pending: {
      bg: '#FDF6E4',
      text: '#9B5D0E',
      border: '#F5DFAA',
      label: 'To Make',
      icon: 'time-outline',
    },
    cooking: {
      bg: '#EEF4FE',
      text: '#1E4DB7',
      border: '#C8DCFB',
      label: 'Making',
      icon: 'flame-outline',
    },
    completed: {
      bg: '#F2ECFC',
      text: '#5B21B6',
      border: '#D4C2F4',
      label: 'Ready',
      icon: 'checkmark-circle-outline',
    },
    delivered: {
      bg: '#EAF7F1',
      text: '#0F6F4E',
      border: '#B3E6D1',
      label: 'Delivered',
      icon: 'checkmark-circle-outline',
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
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  md: {
    shadowColor: '#181126',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 18,
    elevation: 4,
  },
  lg: {
    shadowColor: '#181126',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 28,
    elevation: 8,
  },
  // Use CSS boxShadow on Android/Web instead of Android `elevation`, because
  // Android's elevation shadow cuts out an inner rectangle on translucent views.
  glass: Platform.select({
    ios: {
      shadowColor: '#180A33',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.12,
      shadowRadius: 24,
    },
    default: {
      boxShadow: '0 10px 24px rgba(24, 10, 51, 0.12)',
    },
  }),
};
