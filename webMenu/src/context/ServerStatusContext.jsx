// webMenu/src/context/ServerStatusContext.jsx
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { checkServerHealth, registerApiStatusCallbacks } from "../api";

const ServerStatusContext = createContext(null);

export const ServerStatusProvider = ({ children }) => {
  const [isConnected, setIsConnected] = useState(null); // null = initial check, true = connected, false = disconnected
  const [isChecking, setIsChecking] = useState(false);
  const [connectionError, setConnectionError] = useState(null);
  const [internalError, setInternalError] = useState(null);
  const [lastChecked, setLastChecked] = useState(null);

  const isMountedRef = useRef(true);

  // Core function to check connection with the server
  const checkConnection = useCallback(async () => {
    setIsChecking(true);
    try {
      const result = await checkServerHealth();
      if (!isMountedRef.current) return result.ok;

      if (result.ok) {
        setIsConnected(true);
        setConnectionError(null);
        setLastChecked(new Date());
        return true;
      } else {
        setIsConnected(false);
        const msg = result.error || "Server is not connected. Unable to reach the backend.";
        setConnectionError(msg);
        setLastChecked(new Date());

        // If the server answered with an internal error (5xx)
        if (result.status && result.status >= 500) {
          setInternalError({
            id: Date.now(),
            message: result.error || "Server encountered an internal error",
            status: result.status,
            timestamp: Date.now(),
          });
        }
        return false;
      }
    } catch (err) {
      if (!isMountedRef.current) return false;
      setIsConnected(false);
      setConnectionError(err.message || "Server is not connected.");
      setLastChecked(new Date());
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsChecking(false);
      }
    }
  }, []);

  // Report internal error from anywhere in the app (e.g. from API interceptor)
  const reportInternalError = useCallback((message, status = 500) => {
    setInternalError({
      id: Date.now(),
      message: message || "An unexpected internal server error occurred.",
      status,
      timestamp: Date.now(),
    });
  }, []);

  // Dismiss internal error message
  const dismissInternalError = useCallback(() => {
    setInternalError(null);
  }, []);

  // Report connection status from API calls
  const reportConnectionStatus = useCallback((connected, errorMsg = null) => {
    setIsConnected(connected);
    if (!connected) {
      setConnectionError(errorMsg || "Server is not connected.");
    } else {
      setConnectionError(null);
    }
  }, []);

  // Connect API interceptors with the status context
  useEffect(() => {
    isMountedRef.current = true;

    registerApiStatusCallbacks({
      onConnectionChange: (connected, errorMsg) => {
        if (!isMountedRef.current) return;
        setIsConnected(connected);
        if (!connected) {
          setConnectionError(errorMsg || "Server is not connected.");
        } else {
          setConnectionError(null);
        }
      },
      onInternalError: (errorData) => {
        if (!isMountedRef.current) return;
        setInternalError({
          id: Date.now(),
          message: errorData.message || "Internal Server Error",
          status: errorData.status || 500,
          timestamp: Date.now(),
        });
      },
    });

    // Run initial health check
    checkConnection();

    // Listen to browser network changes
    const handleOnline = () => {
      checkConnection();
    };

    const handleOffline = () => {
      setIsConnected(false);
      setConnectionError("No internet connection detected.");
    };

    const handleFocus = () => {
      checkConnection();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
      registerApiStatusCallbacks(null);
    };
  }, [checkConnection]);

  // Periodic heartbeat polling:
  // Every 6 seconds when disconnected (to auto-reconnect quickly), every 20 seconds when connected
  useEffect(() => {
    const intervalMs = isConnected === false ? 6000 : 20000;
    const timer = setInterval(() => {
      checkConnection();
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isConnected, checkConnection]);

  // Retry function that checks connection and returns status
  const retryConnection = useCallback(async () => {
    return await checkConnection();
  }, [checkConnection]);

  return (
    <ServerStatusContext.Provider
      value={{
        isConnected,
        isChecking,
        connectionError,
        internalError,
        lastChecked,
        checkConnection,
        retryConnection,
        reportInternalError,
        dismissInternalError,
        reportConnectionStatus,
      }}
    >
      {children}
    </ServerStatusContext.Provider>
  );
};

export const useServerStatus = () => {
  const context = useContext(ServerStatusContext);
  if (!context) {
    throw new Error("useServerStatus must be used within a ServerStatusProvider");
  }
  return context;
};
