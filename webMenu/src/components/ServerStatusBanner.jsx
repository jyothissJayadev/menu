// webMenu/src/components/ServerStatusBanner.jsx
import React from "react";
import { WifiOff, AlertCircle, RefreshCw, X, ServerCrash } from "lucide-react";
import { useServerStatus } from "../context/ServerStatusContext";

export const ServerStatusBanner = ({ onRetrySuccess }) => {
  const {
    isConnected,
    isChecking,
    connectionError,
    internalError,
    retryConnection,
    dismissInternalError,
  } = useServerStatus();

  const handleRetry = async () => {
    const success = await retryConnection();
    if (success && onRetrySuccess) {
      onRetrySuccess();
    }
  };

  return (
    <>
      {/* 1. Server Disconnected Banner */}
      {isConnected === false && (
        <div
          role="alert"
          aria-live="assertive"
          className="sticky top-0 z-50 bg-red-600 text-white shadow-lg border-b border-red-700 transition-all duration-300"
        >
          <div className="max-w-4xl mx-auto px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <div className="p-2 bg-red-700/80 rounded-full shrink-0">
                <WifiOff className="w-5 h-5 text-red-100 animate-pulse" />
              </div>
              <div>
                <p className="font-bold tracking-wide text-white">
                  Server Not Connected
                </p>
                <p className="text-red-100 text-xs mt-0.5">
                  {connectionError || "Unable to reach the server. Please check if the server is running."}
                </p>
              </div>
            </div>

            <button
              onClick={handleRetry}
              disabled={isChecking}
              type="button"
              className="inline-flex items-center gap-2 px-4 py-1.5 bg-white text-red-700 hover:bg-red-50 active:scale-95 font-semibold text-xs rounded-lg shadow-sm transition-all disabled:opacity-60 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              {isChecking ? "Checking..." : "Retry Connection"}
            </button>
          </div>
        </div>
      )}

      {/* 2. Internal Server Error Banner / Notification */}
      {internalError && (
        <div
          role="alert"
          aria-live="assertive"
          className="sticky top-0 z-50 bg-amber-500 text-white shadow-lg border-b border-amber-600 transition-all duration-300"
        >
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-600/80 rounded-full shrink-0">
                <ServerCrash className="w-5 h-5 text-amber-100" />
              </div>
              <div>
                <p className="font-bold tracking-wide">
                  Internal Server Error {internalError.status ? `(${internalError.status})` : ""}
                </p>
                <p className="text-amber-100 text-xs mt-0.5 break-words">
                  {internalError.message || "An unexpected error occurred on the server."}
                </p>
              </div>
            </div>

            <button
              onClick={dismissInternalError}
              type="button"
              aria-label="Dismiss error"
              className="p-1.5 hover:bg-amber-600/60 rounded-md transition-colors cursor-pointer text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
