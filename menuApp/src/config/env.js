// src/config/env.js
import { Platform } from 'react-native';

const DEFAULT_LOCAL_API_URL =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:4000/api'
    : 'http://localhost:4000/api';

function trimTrailingSlash(value) {
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
}

function normalizeEndpointPath(value, fallback) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return fallback;
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Extract scheme + host (+ optional port) from an absolute URL.
 */
export function getOrigin(url) {
  if (!url || typeof url !== 'string') return '';
  const match = url.match(/^(https?:\/\/[^/]+)/i);
  return match ? match[1] : '';
}

// Note: Expo inlines process.env.EXPO_PUBLIC_* ONLY when accessed statically.
const RAW_API_URL = trimTrailingSlash(process.env.EXPO_PUBLIC_API_URL);
const RAW_API_FALLBACK_URL = trimTrailingSlash(process.env.EXPO_PUBLIC_API_FALLBACK_URL);
const RAW_BASE_URL = trimTrailingSlash(process.env.EXPO_PUBLIC_BASE_URL);
const RAW_MEDIA_BASE_URL = trimTrailingSlash(process.env.EXPO_PUBLIC_MEDIA_BASE_URL);
const RAW_HEALTH_ENDPOINT = process.env.EXPO_PUBLIC_HEALTH_ENDPOINT;
const RAW_UPLOAD_ENDPOINT = process.env.EXPO_PUBLIC_UPLOAD_ENDPOINT;
const RAW_API_TIMEOUT_MS = process.env.EXPO_PUBLIC_API_TIMEOUT_MS;
const RAW_HEALTH_TIMEOUT_MS = process.env.EXPO_PUBLIC_HEALTH_TIMEOUT_MS;
const RAW_POLL_INTERVAL_MS = process.env.EXPO_PUBLIC_POLL_INTERVAL_MS;

if (!RAW_API_URL) {
  console.warn(
    '[env] EXPO_PUBLIC_API_URL is not set in .env; falling back to local development API URL.'
  );
}

const API_URL = RAW_API_URL || DEFAULT_LOCAL_API_URL;
const BASE_URL = RAW_BASE_URL || API_URL.replace(/\/api\/?$/, '');

export const ENV = {
  API_URL,
  API_FALLBACK_URL: RAW_API_FALLBACK_URL,
  BASE_URL,
  MEDIA_BASE_URL: RAW_MEDIA_BASE_URL || BASE_URL,
  HEALTH_ENDPOINT: normalizeEndpointPath(RAW_HEALTH_ENDPOINT, '/health'),
  UPLOAD_ENDPOINT: normalizeEndpointPath(RAW_UPLOAD_ENDPOINT, '/upload'),
  API_TIMEOUT_MS: parsePositiveInt(RAW_API_TIMEOUT_MS, 8000),
  HEALTH_TIMEOUT_MS: parsePositiveInt(RAW_HEALTH_TIMEOUT_MS, 5000),
  POLL_INTERVAL_MS: parsePositiveInt(RAW_POLL_INTERVAL_MS, 3000),
};

/**
 * Resolve relative image/media paths against the configured .env base URLs
 * while leaving absolute http(s), file, blob, and data URIs untouched.
 */
export function resolveMediaUrl(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const trimmed = uri.trim();
  if (!trimmed) return '';

  if (/^(https?:|file:|blob:|data:|content:)/i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/')) {
    return ENV.BASE_URL ? `${ENV.BASE_URL}${trimmed}` : trimmed;
  }

  const mediaBase = ENV.MEDIA_BASE_URL || ENV.BASE_URL;
  return mediaBase ? `${mediaBase}/${trimmed}` : trimmed;
}
