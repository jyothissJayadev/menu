// src/services/api.js
import { Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { ENV, getOrigin, resolveMediaUrl } from '../config/env';
import { clearRefreshToken, readRefreshToken, saveRefreshToken } from './sessionStorage';

const CONFIGURED_API_URL = ENV.API_URL;
const CONFIGURED_FALLBACK_URL = ENV.API_FALLBACK_URL;
const PRIMARY_ORIGIN = getOrigin(CONFIGURED_API_URL);
const FALLBACK_ORIGIN = getOrigin(CONFIGURED_FALLBACK_URL);

let activeBaseUrl = CONFIGURED_API_URL;

export const API_BASE_URL = CONFIGURED_API_URL;
export const getActiveBaseUrl = () => activeBaseUrl;
export { resolveMediaUrl };

// Callbacks registered by AppContext / ServerStatus layer to be notified
let apiCallbacks = {
  onConnectionChange: null,
  onInternalError: null,
};

export function registerApiCallbacks(callbacks) {
  if (!callbacks) {
    apiCallbacks = { onConnectionChange: null, onInternalError: null };
  } else {
    apiCallbacks = {
      onConnectionChange: callbacks.onConnectionChange || null,
      onInternalError: callbacks.onInternalError || null,
    };
  }
}

/**
 * Fetch wrapper that falls back to the current build’s optional fallback URL
 * and the primary origin is unreachable.
 */
async function fetchWithFallback(url, options = {}, timeoutMs = ENV.API_TIMEOUT_MS, allowFallback = true) {
  const hasConfiguredFallback =
    allowFallback &&
    Boolean(PRIMARY_ORIGIN) &&
    Boolean(FALLBACK_ORIGIN) &&
    PRIMARY_ORIGIN !== FALLBACK_ORIGIN &&
    url.startsWith(PRIMARY_ORIGIN);

  if (hasConfiguredFallback) {
    const primaryTimeout = Math.min(2500, timeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), primaryTimeout);
    try {
      const res = await fetch(url, {
        ...options,
        signal: options.signal || controller.signal,
      });
      clearTimeout(timer);
      return res;
    } catch {
      clearTimeout(timer);
      const fallbackUrl = `${FALLBACK_ORIGIN}${url.slice(PRIMARY_ORIGIN.length)}`;
      const fallbackController = new AbortController();
      const fallbackTimer = setTimeout(() => fallbackController.abort(), timeoutMs);
      try {
        const res = await fetch(fallbackUrl, {
          ...options,
          signal: options.signal || fallbackController.signal,
        });
        clearTimeout(fallbackTimer);
        if (activeBaseUrl.startsWith(PRIMARY_ORIGIN)) {
          activeBaseUrl = `${FALLBACK_ORIGIN}${activeBaseUrl.slice(PRIMARY_ORIGIN.length)}`;
        }
        return res;
      } catch (fallbackErr) {
        clearTimeout(fallbackTimer);
        throw fallbackErr;
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: options.signal || controller.signal,
    });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

/**
 * Health check endpoint to test if backend server is online and healthy
 */
export async function checkHealth(timeoutMs = ENV.HEALTH_TIMEOUT_MS) {
  const base = activeBaseUrl || API_BASE_URL;
  const healthPath = ENV.HEALTH_ENDPOINT;

  try {
    let res = await fetchWithFallback(
      `${base}${healthPath}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      timeoutMs
    ).catch(() => null);

    // If /api/health returned 404 or failed, check root /health
    if (!res || res.status === 404) {
      const rootUrl =
        base === CONFIGURED_API_URL && ENV.BASE_URL
          ? ENV.BASE_URL
          : base.replace(/\/api\/?$/, '');
      res = await fetchWithFallback(
        `${rootUrl}${healthPath}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
        },
        timeoutMs
      ).catch(() => null);
    }

    if (!res) {
      return {
        ok: false,
        status: 0,
        error: 'Server is not connected. Unable to reach backend server.',
      };
    }

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: true, data };
    }

    let errorMessage = `Server returned status ${res.status}`;
    try {
      const errJson = await res.json();
      errorMessage = errJson.error || errJson.message || errorMessage;
    } catch { /* Keep the HTTP status message for non-JSON responses. */ }

    return {
      ok: false,
      status: res.status,
      error: errorMessage,
    };
  } catch (err) {
    const isTimeout = err.name === 'AbortError';
    const msg = isTimeout
      ? 'Connection timed out. Server is not responding.'
      : 'Server is not connected. Unable to reach backend server.';
    return {
      ok: false,
      status: 0,
      error: msg,
    };
  }
}

/**
 * Centralized fetch helper that intercepts connectivity issues and internal server errors
 */
export async function apiRequest(endpoint, options = {}, timeoutMs = ENV.API_TIMEOUT_MS) {
  const authEndpoint = ['/auth/login', '/auth/refresh', '/auth/logout'].includes(endpoint);
  const token = authEndpoint ? null : staffToken;
  const currentSession = refreshToken;
  if (!token && !authEndpoint) {
    const error = new Error('Sign in to continue.');
    error.status = 401;
    throw error;
  }
  const url = `${API_BASE_URL}${endpoint}`;
  const multipart = options.body instanceof FormData;
  const send = (accessToken) => fetchWithFallback(url, {
    ...options,
    headers: {
      ...(multipart ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
  }, timeoutMs, false);

  try {
    let res = await send(token);
    if (res.status === 401 && token && staffToken && currentSession === refreshToken) {
      const renewed = staffToken === token ? await refreshAccessToken() : staffToken;
      if (renewed && renewed === staffToken && currentSession === refreshToken) res = await send(renewed);
    }

    // 1. Internal Server Error (5xx)
    if (res.status >= 500) {
      let serverErrorMsg = `Internal Server Error (${res.status})`;
      try {
        const errJson = await res.json();
        serverErrorMsg = errJson.error || errJson.message || serverErrorMsg;
      } catch { /* Keep the HTTP status message for non-JSON responses. */ }

      if (apiCallbacks.onInternalError) {
        apiCallbacks.onInternalError({
          status: res.status,
          message: serverErrorMsg,
        });
      }

      const internalErr = new Error(serverErrorMsg);
      internalErr.status = res.status;
      internalErr.isInternalError = true;
      throw internalErr;
    }

    // 2. Client Error (4xx)
    if (!res.ok) {
      let clientErrorMsg = `Request failed (${res.status})`;
      try {
        const errJson = await res.json();
        clientErrorMsg = errJson.error || errJson.message || clientErrorMsg;
      } catch { /* Keep the HTTP status message for non-JSON responses. */ }

      const clientErr = new Error(clientErrorMsg);
      clientErr.status = res.status;
      throw clientErr;
    }

    // 3. Success: Server is healthy and connected
    if (apiCallbacks.onConnectionChange) {
      apiCallbacks.onConnectionChange(true);
    }

    return await res.json();
  } catch (err) {
    // If it's an internal server error already reported
    if (err.isInternalError) {
      throw err;
    }

    if (err.name === 'AbortError' && endpoint === ENV.UPLOAD_ENDPOINT) {
      throw new Error('Image upload timed out. Try a smaller photo or try again.');
    }

    // If network / connection failure
    if (
      err.name === 'AbortError' ||
      err.name === 'TypeError' ||
      err.message?.includes('fetch failed') ||
      err.message?.includes('Network request failed') ||
      err.message?.includes('Failed to fetch') ||
      err.message?.includes('NetworkError') ||
      err.code === 'ECONNREFUSED'
    ) {
      const netMsg = 'Server is not connected. Unable to communicate with the server.';
      if (apiCallbacks.onConnectionChange) {
        apiCallbacks.onConnectionChange(false, netMsg);
      }
      const netErr = new Error(netMsg);
      netErr.isNetworkError = true;
      throw netErr;
    }

    throw err;
  }
}

let staffToken = null;
let refreshToken = null;
let staffUser = null;
let refreshRequest = null;
let onSessionExpired = null;

export function hasStaffSession() {
  return Boolean(staffToken);
}

export function getCurrentUser() {
  return staffUser;
}

function authRequest(endpoint, body) {
  return apiRequest(endpoint, { method: 'POST', body: JSON.stringify(body) });
}

function clearSession() {
  staffToken = null;
  refreshToken = null;
  staffUser = null;
  refreshRequest = null;
  onSessionExpired = null;
  return clearRefreshToken();
}

function refreshAccessToken() {
  if (refreshRequest) return refreshRequest;
  const current = refreshToken;
  if (!current) return Promise.resolve(null);

  const request = (async () => {
    try {
      const data = await authRequest('/auth/refresh', { refreshToken: current });
      const token = data?.token;
      if (!token) throw new Error('The server did not return a staff session.');
      if (refreshToken !== current) return null;
      staffToken = token;
      if (data.user) rememberProfile(data.user);
      return token;
    } catch (err) {
      if (err.status !== 401) throw err;
      if (refreshToken === current) {
        const expire = onSessionExpired;
        try {
          await clearSession();
        } finally {
          expire?.();
        }
      }
      return null;
    }
  })();
  refreshRequest = request;
  const reset = () => {
    if (refreshRequest === request) refreshRequest = null;
  };
  request.then(reset, reset);
  return request;
}

export async function restoreSession(onExpired) {
  const saved = await readRefreshToken();
  if (!saved) return false;
  refreshToken = saved;
  onSessionExpired = onExpired;
  return Boolean(await refreshAccessToken());
}

export async function login(phone, password, onExpired) {
  const data = await authRequest('/auth/login', { phone, password });
  if (!data.token || !data.refreshToken) throw new Error('The server did not return a renewable session.');
  await saveRefreshToken(data.refreshToken);
  staffToken = data.token;
  refreshToken = data.refreshToken;
  staffUser = data.user || null;
  onSessionExpired = onExpired;
}

export async function logout() {
  const current = refreshToken;
  await clearSession();
  if (current) await authRequest('/auth/logout', { refreshToken: current });
}

export async function getShopStatus() {
  try {
    return await apiRequest('/shop');
  } catch {
    return null;
  }
}

export function updateShopStatus(isOpen) {
  return apiRequest('/shop', { method: 'PUT', body: JSON.stringify({ isOpen }) });
}

/**
 * Fetch menu items and categories
 * all=true ensures staff receives all items including unavailable/sold-out
 */
export async function getMenu() {
  try {
    return await apiRequest(`/menu/staff`);
  } catch (err) {
    console.warn('API getMenu error:', err.message);
    return null;
  }
}

/**
 * Fetch live orders for kitchen staff
 */
export async function getOrders() {
  try {
    return await apiRequest(`/orders`);
  } catch (err) {
    console.warn('API getOrders error:', err.message);
    return null;
  }
}

/**
 * Update order status (advance or revert)
 */
export async function updateOrderStatus(orderId, status, reason) {
  try {
    return await apiRequest(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    });
  } catch (err) {
    console.warn('API updateOrderStatus error:', err.message);
    return null;
  }
}

/**
 * Create a new cake item
 */
export async function createMenuItem(itemData) {
  try {
    return await apiRequest(`/menu/items`, {
      method: 'POST',
      body: JSON.stringify(itemData),
    });
  } catch (err) {
    console.warn('API createMenuItem error:', err.message);
    return null;
  }
}

/**
 * Update a cake item (e.g. stock toggle, price edit)
 */
export async function updateMenuItem(itemId, updates) {
  try {
    return await apiRequest(`/menu/items/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  } catch (err) {
    console.warn('API updateMenuItem error:', err.message);
    return null;
  }
}

/**
 * Delete a cake item
 */
export async function deleteMenuItem(itemId) {
  try {
    return await apiRequest(`/menu/items/${itemId}`, {
      method: 'DELETE',
    });
  } catch (err) {
    console.warn('API deleteMenuItem error:', err.message);
    return null;
  }
}

/**
 * Create a new order (e.g. from app testing or staff manual entry)
 */
export function createOrder(orderData) {
  return apiRequest('/orders/manual', { method: 'POST', body: JSON.stringify(orderData) });
}

/**
 * Update an existing order's details (customer info, schedule, notes, items)
 */
export function updateOrder(orderId, orderData) {
  return apiRequest(`/orders/${encodeURIComponent(orderId)}`, {
    method: 'PUT',
    body: JSON.stringify(orderData),
  });
}

/**
 * Create category
 */
export async function createCategory(name) {
  try {
    return await apiRequest(`/menu/categories`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  } catch (err) {
    console.warn('API createCategory error:', err.message);
    return null;
  }
}

/**
 * Reorder categories by submitting updated array of category IDs
 */
export async function reorderCategories(orderedIds) {
  try {
    return await apiRequest(`/menu/categories/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ orderedIds }),
    });
  } catch (err) {
    console.warn('API reorderCategories error:', err.message);
    return null;
  }
}

/**
 * Upload an image file (e.g. from gallery or camera) to Cloudinary / cloud storage
 */
async function preparePhoto(uri) {
  try {
    const context = ImageManipulator.manipulate(uri, { maxWidth: 1600, maxHeight: 1600 });
    const image = await context.renderAsync();
    return await image.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.85,
      base64: Platform.OS !== 'web',
    });
  } catch {
    throw new Error('This photo could not be opened. Choose a JPEG or PNG, or take a new photo.');
  }
}

export async function prepareImageUpload(fileUri) {
  return imageUploadBody(await preparePhoto(fileUri));
}

export async function imageUploadBody(photo) {
  if (Platform.OS === 'web') {
    const response = await fetch(photo.uri);
    if (!response.ok) throw new Error('Could not read the prepared photo.');
    const body = new FormData();
    body.append('image', await response.blob(), 'cake.jpg');
    return body;
  }
  if (!photo.base64) throw new Error('Could not read the prepared photo.');
  return JSON.stringify({ imageBase64: photo.base64 });
}

export async function uploadMenuPhoto(fileUri, prepareMask = true) {
  const body = await prepareImageUpload(fileUri);
  const endpoint = prepareMask ? `${ENV.UPLOAD_ENDPOINT}?prepare_mask=true` : ENV.UPLOAD_ENDPOINT;
  const result = await apiRequest(endpoint, { method: 'POST', body }, Math.max(ENV.API_TIMEOUT_MS, 90000));
  if (!result?.success || !/^(https?:\/\/|\/uploads\/)/i.test(result.url || '')) {
    throw new Error('The server did not return a usable image URL.');
  }
  return result;
}

export function getRecognitionCakes() {
  return apiRequest('/admin/cakes');
}

export function getCakeReferencePhotos(cakeId) {
  return apiRequest(
    `/admin/cakes/${encodeURIComponent(cakeId)}/images?inline=true`,
    {},
    Math.max(ENV.API_TIMEOUT_MS, 20000)
  );
}

export function createRecognitionCake(details) {
  return apiRequest('/admin/cakes', { method: 'POST', body: JSON.stringify(details) });
}

export function uploadCakeReference(cakeId, body, prepared = false, sourcePhotoUrl = null) {
  const query = [
    prepared && 'prepared=true',
    sourcePhotoUrl && `source_photo_url=${encodeURIComponent(sourcePhotoUrl)}`,
  ].filter(Boolean).join('&');
  const suffix = query ? `?${query}` : '';
  return apiRequest(
    `/admin/cakes/${encodeURIComponent(cakeId)}/images${suffix}`,
    { method: 'POST', body },
    Math.max(ENV.API_TIMEOUT_MS, 90000)
  );
}

export function identifyCake(body) {
  return apiRequest('/identify', { method: 'POST', body }, Math.max(ENV.API_TIMEOUT_MS, 20000));
}

export function segmentCakePhoto(body) {
  return apiRequest('/identify/segment', { method: 'POST', body }, Math.max(ENV.API_TIMEOUT_MS, 60000));
}

export function replaceCakeReference(cakeId, imageId, body) {
  return apiRequest(
    `/admin/cakes/${encodeURIComponent(cakeId)}/images/${encodeURIComponent(imageId)}`,
    { method: 'PUT', body },
    Math.max(ENV.API_TIMEOUT_MS, 45000)
  );
}

export async function getStaffDirectory() {
  const session = refreshToken;
  const users = await apiRequest('/users');
  const profile = users.find(user => user.id === staffUser?.id);
  if (!profile || session !== refreshToken) throw new Error('Could not load your staff profile.');
  rememberProfile(profile);
  return { profile: staffUser, employees: users.filter(user => user.id !== profile.id) };
}

export function createStaffUser(user) {
  return apiRequest('/users', { method: 'POST', body: JSON.stringify(user) });
}

export const getBoard = (revision) => apiRequest(`/kitchen?since=${revision}`);
export function saveBatch(data, id) {
  const suffix = ['remove', 'revert', 'cancel'].includes(data.action) ? '/corrections' : '';
  return apiRequest(id ? `/kitchen/${id}${suffix}` : '/kitchen', {
    method: id ? 'PATCH' : 'POST',
    body: JSON.stringify(data),
  });
}

export function transferStock(from, items) {
  return apiRequest('/kitchen/transfer', {
    method: 'POST', body: JSON.stringify({ from, items }),
  });
}

export function submitChillerAudit(payload) {
  return apiRequest('/kitchen/audit', {
    method: 'POST', body: JSON.stringify(payload),
  });
}

function rememberProfile(profile) {
  if (profile.id !== staffUser?.id || (profile.shopRevision || 0) >= (staffUser?.shopRevision || 0)) {
    staffUser = profile;
  }
  return staffUser;
}

export async function selectActiveShop(activeShop) {
  const session = refreshToken;
  const profile = await apiRequest('/users/me', {
    method: 'PATCH', body: JSON.stringify({ activeShop }),
  });
  if (session !== refreshToken || profile?.id !== staffUser?.id || profile?.activeShop !== activeShop) {
    throw new Error('Could not save the active shop. Refresh your account.');
  }
  return rememberProfile(profile);
}

export async function updateMyProfilePhoto(fileUri) {
  const session = refreshToken;
  const body = await prepareImageUpload(fileUri);
  const profile = await apiRequest(
    '/users/me/photo',
    { method: 'POST', body },
    Math.max(ENV.API_TIMEOUT_MS, 90000)
  );
  if (session !== refreshToken || profile?.id !== staffUser?.id) {
    throw new Error('Could not update profile photo. Please try again.');
  }
  return rememberProfile(profile);
}

export async function removeMyProfilePhoto() {
  const session = refreshToken;
  const profile = await apiRequest('/users/me/photo', { method: 'DELETE' });
  if (session !== refreshToken || profile?.id !== staffUser?.id) {
    throw new Error('Could not remove profile photo. Please try again.');
  }
  return rememberProfile(profile);
}
