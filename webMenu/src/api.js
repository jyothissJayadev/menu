// webMenu/src/api.js
export const API_BASE_URL = (import.meta.env?.VITE_API_URL || "/api").replace(/\/+$/, "");

// Callbacks registered by ServerStatusContext to be notified on network/server errors
let apiCallbacks = {
  onConnectionChange: null,
  onInternalError: null,
};

export function registerApiStatusCallbacks(callbacks) {
  if (!callbacks) {
    apiCallbacks = { onConnectionChange: null, onInternalError: null };
  } else {
    apiCallbacks = {
      onConnectionChange: callbacks.onConnectionChange || null,
      onInternalError: callbacks.onInternalError || null,
    };
  }
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const cancel = () => controller.abort(options.signal.reason);
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    options.signal?.removeEventListener("abort", cancel);
    clearTimeout(timer);
  }
}

/**
 * Health check endpoint to verify connection with the backend server
 */
export async function checkServerHealth(timeoutMs = 5000) {

  try {
    const res = await fetchWithTimeout(`${API_BASE_URL}/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
    }, timeoutMs).catch(() => null);

    if (!res) {
      return {
        ok: false,
        status: 0,
        error: "Server is not connected. Unable to connect to backend service.",
      };
    }

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.status === "ok" && data.connected === true) return { ok: true, data };
      return { ok: false, status: res.status, error: "Unexpected response from the backend health endpoint." };
    }

    // Server responded with error status (e.g. 500, 503)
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
    const isTimeout = err.name === "AbortError";
    const msg = isTimeout
      ? "Server connection timed out. Server is not responding."
      : "Server is not connected. Unable to connect to backend service.";
    return {
      ok: false,
      status: 0,
      error: msg,
    };
  }
}

/**
 * Centralized fetch wrapper that intercepts network issues and internal server errors
 */
export async function apiFetch(endpoint, options = {}, timeoutMs = 8000) {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE_URL}${endpoint}`;

  const fetchOptions = {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(options.headers || {}),
    },
  };

  try {
    const res = await fetchWithTimeout(url, fetchOptions, timeoutMs);

    // 1. Check for Internal Server Errors (5xx)
    if (res.status >= 500) {
      let serverErrorMessage = `Internal Server Error (${res.status})`;
      try {
        const errorData = await res.json();
        serverErrorMessage = errorData.error || errorData.message || serverErrorMessage;
      } catch { /* Keep the HTTP status message for non-JSON responses. */ }

      // Notify the application layer of the internal error
      if (apiCallbacks.onInternalError) {
        apiCallbacks.onInternalError({
          status: res.status,
          message: serverErrorMessage,
        });
      }

      const internalErr = new Error(serverErrorMessage);
      internalErr.status = res.status;
      internalErr.isInternalError = true;
      throw internalErr;
    }

    // 2. Check for Client Errors (4xx)
    if (!res.ok) {
      let clientErrorMessage = `Request failed (${res.status})`;
      try {
        const errorData = await res.json();
        clientErrorMessage = errorData.error || errorData.message || clientErrorMessage;
      } catch { /* Keep the HTTP status message for non-JSON responses. */ }

      const clientErr = new Error(clientErrorMessage);
      clientErr.status = res.status;
      throw clientErr;
    }

    // 3. Success: Server is healthy and connected
    if (apiCallbacks.onConnectionChange) {
      apiCallbacks.onConnectionChange(true);
    }

    return await res.json();
  } catch (err) {
    // If it was an internal server error (5xx) already handled above, re-throw
    if (options.signal?.aborted || err.isInternalError) {
      throw err;
    }

    // If network connection failed (fetch failed, aborted, offline)
    const isBrowserOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (
      err.name === "AbortError" ||
      err.name === "TypeError" ||
      err.message?.includes("Failed to fetch") ||
      err.message?.includes("fetch failed") ||
      err.message?.includes("NetworkError") ||
      err.code === "ECONNREFUSED" ||
      isBrowserOffline
    ) {
      const offlineMsg = isBrowserOffline
        ? "No internet connection detected."
        : "Server is not connected. Unable to reach backend server.";

      if (apiCallbacks.onConnectionChange) {
        apiCallbacks.onConnectionChange(false, offlineMsg);
      }

      const netErr = new Error(offlineMsg);
      netErr.isNetworkError = true;
      throw netErr;
    }

    // Re-throw other errors (e.g. 4xx)
    throw err;
  }
}

/**
 * Fetch Lavino menu categories and items
 */
export async function fetchMenu() {
  try {
    return await apiFetch(`/menu`);
  } catch (err) {
    console.error("fetchMenu error:", err);
    throw err;
  }
}

async function scanCakePhoto(file, mode, signal) {
  const body = new FormData();
  body.append("image", file);
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/menu/identify/${mode}`,
    { method: "POST", body, signal },
    60000
  );
  const data = await response.json().catch(() => null);
  signal?.throwIfAborted?.();
  if (!response.ok || !Array.isArray(data?.cakes)) {
    const error = new Error(response.status < 500 && response.status !== 404 && data?.error
      ? data.error
      : "Couldn't scan the camera view. Try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function scanLiveCake(file, signal, mode) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => {
    controller.abort(new DOMException("The scan timed out. Try scanning again.", "TimeoutError"));
  }, 60000);
  try {
    return await scanCakePhoto(file, mode, controller.signal);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export function maskedCakeFile(cake) {
  const bytes = Uint8Array.from(atob(cake.crop), (character) => character.charCodeAt(0));
  return new File([bytes], "masked-cake.jpg", { type: "image/jpeg" });
}

export function searchCakePhoto(file, signal) {
  const body = new FormData();
  body.append("image", file);
  return apiFetch("/menu/identify", { method: "POST", body, signal }, 20000);
}

/**
 * Create a new customer order
 */
export async function createOrder(orderData) {
  try {
    return await apiFetch(`/orders`, {
      method: "POST",
      body: JSON.stringify(orderData),
    });
  } catch (err) {
    console.error("createOrder error:", err);
    throw err;
  }
}

/**
 * Fetch order tracking status
 */
export async function fetchOrderStatus(orderId) {
  try {
    return await apiFetch(`/orders/${orderId}`);
  } catch (err) {
    console.error("fetchOrderStatus error:", err);
    throw err;
  }
}
