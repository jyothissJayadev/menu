import { useEffect, useRef } from "react";
import { ScanLine, X } from "lucide-react";
import { LiveCakeSearch } from "./LiveCakeSearch";

export const CakeSearchModal = ({ onClose }) => {
  const closeRef = useRef(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-foreground/55 backdrop-blur-xs transition-opacity animate-in fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cake-search-title"
    >
      <div
        className="relative bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-divider shadow-[0_20px_48px_rgba(23,11,40,0.24)] overflow-hidden flex flex-col max-h-[90vh] animate-in slide-in-from-bottom-6 sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-divider flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-primary-light text-primary flex items-center justify-center shrink-0">
              <ScanLine className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="cake-search-title"
                className="font-display font-semibold text-base text-foreground leading-tight truncate"
              >
                Identify a cake
              </h2>
              <p className="text-xs text-secondary truncate">
                Point your camera at a display cake
              </p>
            </div>
          </div>

          <button
            type="button"
            ref={closeRef}
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-surface-alt hover:bg-primary-light text-secondary hover:text-foreground flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <LiveCakeSearch />
      </div>
    </div>
  );
};
