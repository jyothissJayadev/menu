// webMenu/src/components/AppHeader.jsx
import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

/**
 * Shared sticky header aligned with menuApp/src/components/Header.jsx.
 */
export const AppHeader = ({
  title = "Lavino Cake Studio",
  subtitle = "Cherupuzha • Cake Studio & Kitchen",
  backTo = null,
  backLabel = "Back",
  maxWidthClass = "max-w-4xl",
  rightSlot = null,
}) => {
  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] sticky top-0 z-30">
      <div className={`${maxWidthClass} mx-auto px-4 py-3 flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          {backTo ? (
            <Link
              to={backTo}
              className="w-9 h-9 rounded-xl bg-primary-soft hover:bg-primary-light border border-primary-border/70 flex items-center justify-center transition-colors text-primary-dark shrink-0"
              title={backLabel}
              aria-label={backLabel}
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
          ) : (
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-[11px] bg-primary border border-[#B68A4A]/70 flex items-center justify-center text-white shadow-[0_1px_3px_rgba(26,16,43,0.14)] shrink-0">
              <span className="text-lg sm:text-xl font-black leading-none">L</span>
            </div>
          )}

          <div className="min-w-0">
            <h1 className="font-extrabold text-base sm:text-lg text-foreground leading-tight tracking-[0.2px] truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[11px] font-medium text-secondary truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
      </div>
    </header>
  );
};
