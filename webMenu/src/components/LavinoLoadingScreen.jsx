// webMenu/src/components/LavinoLoadingScreen.jsx
import React from "react";
import lavinoLogo from "../assets/lavino-logo.png";

export const LavinoLoadingScreen = ({
  subtitle = "Preparing the cake showcase",
}) => {
  return (
    <div
      className="min-h-screen bg-primary relative flex flex-col items-center justify-center p-6 overflow-hidden select-none"
      role="status"
      aria-label="Loading Lavino Cake Studio"
    >
      <div className="pointer-events-none absolute -top-28 -right-24 w-80 h-80 rounded-full bg-accent/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-primary-deep/70 blur-3xl" />

      <div className="relative z-10 flex flex-col items-center text-center animate-in fade-in">
        <div className="relative w-28 h-28 flex items-center justify-center mb-6">
          <span className="lavino-pulse-ring absolute w-24 h-24 rounded-3xl border border-gold bg-white/10" />
          <div className="relative p-0.5 rounded-3xl ring-1 ring-gold/50 shadow-[0_14px_32px_rgba(0,0,0,0.3)]">
            <img
              src={lavinoLogo}
              alt="Lavino Cake Studio"
              className="w-22 h-22 rounded-[22px] object-cover block"
            />
          </div>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-wide">
          Lavino
        </h1>
        <p className="mt-1.5 text-sm font-medium text-primary-border">
          {subtitle}
        </p>

        <div className="flex items-center gap-2 mt-8" aria-hidden="true">
          <span
            className="lavino-dot w-2 h-2 rounded-full bg-gold-light"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="lavino-dot w-2 h-2 rounded-full bg-gold-light"
            style={{ animationDelay: "180ms" }}
          />
          <span
            className="lavino-dot w-2 h-2 rounded-full bg-gold-light"
            style={{ animationDelay: "360ms" }}
          />
        </div>
      </div>
    </div>
  );
};
