// webMenu/src/components/AppHeader.jsx
import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import lavinoLogo from "../assets/lavino-logo.png";

/**
 * Shared sticky studio header for Lavino web menu routes.
 */
export const AppHeader = ({
  title = "Lavino Cake Studio",
  subtitle = "Cherupuzha",
  backTo = null,
  backLabel = "Back",
  maxWidthClass = "max-w-5xl",
  rightSlot = null,
}) => {
  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-divider sticky top-0 z-30">
      <div className={`${maxWidthClass} mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          {backTo ? (
            <Link
              to={backTo}
              className="w-9 h-9 rounded-full bg-surface-alt hover:bg-primary-light border border-divider flex items-center justify-center transition-colors text-primary-dark shrink-0"
              title={backLabel}
              aria-label={backLabel}
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
          ) : (
            <Link to="/" className="shrink-0 rounded-xl ring-1 ring-gold/35 overflow-hidden">
              <img
                src={lavinoLogo}
                alt="Lavino Cake Studio"
                className="w-9 h-9 sm:w-10 sm:h-10 object-cover block"
              />
            </Link>
          )}

          <div className="min-w-0">
            <h1 className="font-display font-semibold text-lg sm:text-xl text-foreground leading-tight tracking-tight truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs font-medium text-secondary truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {rightSlot ? <div className="flex items-center gap-2 shrink-0">{rightSlot}</div> : null}
      </div>
    </header>
  );
};
