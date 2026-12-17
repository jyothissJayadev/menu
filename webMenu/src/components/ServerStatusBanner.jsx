// webMenu/src/components/ServerStatusBanner.jsx
import React from "react";
import { WifiOff, RefreshCw, X, ServerCrash } from "lucide-react";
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
      {isConnected === false && (
        <div
          role="alert"
          aria-live="assertive"
          className="sticky top-0 z-50 bg-danger text-white border-b border-black/10"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-sm">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <div className="p-1.5 bg-white/15 rounded-full shrink-0">
                <WifiOff className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="font-semibold text-white">
                  Studio server offline
                </p>
                <p className="text-white/85 text-xs">
                  {connectionError || "Check your internet connection or try again in a moment."}
                </p>
              </div>
            </div>

            <button
              onClick={handleRetry}
              disabled={isChecking}
              type="button"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white text-danger hover:bg-danger-light active:scale-95 font-semibold text-xs rounded-full transition-all disabled:opacity-60 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              <span>{isChecking ? "Checking..." : "Try again"}</span>
            </button>
          </div>
        </div>
      )}

      {internalError && (
        <div
          role="alert"
          aria-live="assertive"
          className="sticky top-0 z-50 bg-amber-700 text-white border-b border-black/10"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-1.5 bg-white/15 rounded-full shrink-0">
                <ServerCrash className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold">
                  Server error {internalError.status ? `(${internalError.status})` : ""}
                </p>
                <p className="text-white/85 text-xs truncate">
                  {internalError.message || "Something went wrong on the server. Please try again."}
                </p>
              </div>
            </div>

            <button
              onClick={dismissInternalError}
              type="button"
              aria-label="Dismiss error"
              className="p-1.5 hover:bg-white/15 rounded-full transition-colors cursor-pointer text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
